ALTER TABLE patient_data_requests
  ADD COLUMN revision integer NOT NULL DEFAULT 0,
  ADD COLUMN hold_reason text CHECK (hold_reason IN ('diary_retention','unresolved_dispute','legal_direction')),
  ADD COLUMN review_on date,
  ADD COLUMN outcome text CHECK (outcome IN ('copy_provided','correction_handled','deletion_handled','request_withdrawn')),
  ADD CONSTRAINT retention_review CHECK (
    (hold_reason IS NULL AND review_on IS NULL) OR
    (hold_reason IS NOT NULL AND review_on IS NOT NULL AND kind='deletion' AND state='reviewing')
  );
CREATE TABLE patient_request_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  request_id uuid NOT NULL REFERENCES patient_data_requests(id),
  workspace_id uuid NOT NULL,
  reviewer_id text NOT NULL,
  state text NOT NULL, hold_reason text, review_on date, outcome text,
  created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  FOREIGN KEY(workspace_id,reviewer_id) REFERENCES accounts
);
ALTER TABLE patient_request_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY request_events_read ON patient_request_events FOR SELECT TO medbook_clinic
  USING (workspace_id = (SELECT workspace FROM medbook_session_actor()) AND
    EXISTS (SELECT FROM patient_data_requests r WHERE r.id=request_id AND
      ((SELECT role FROM medbook_session_actor())='admin' OR r.account_id=(SELECT account FROM medbook_session_actor()))));
GRANT SELECT ON patient_request_events TO medbook_clinic,medbook_service;
CREATE POLICY service_read ON patient_request_events FOR SELECT TO medbook_service USING (true);
CREATE POLICY privacy_admin_update ON patient_data_requests AS RESTRICTIVE FOR UPDATE TO medbook_clinic
  USING ((SELECT role FROM medbook_session_actor())='admin') WITH CHECK ((SELECT role FROM medbook_session_actor())='admin' AND reviewer_id=(SELECT account FROM medbook_session_actor()));
CREATE POLICY privacy_patient_insert ON patient_data_requests AS RESTRICTIVE FOR INSERT TO medbook_clinic
  WITH CHECK ((SELECT role FROM medbook_session_actor())='patient' AND account_id=(SELECT account FROM medbook_session_actor()) AND state='received' AND reviewer_id IS NULL AND outcome IS NULL AND hold_reason IS NULL);
REVOKE DELETE ON patient_data_requests FROM medbook_clinic;
CREATE FUNCTION medbook_record_request_review() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
  IF OLD.state='closed' OR OLD.account_id<>NEW.account_id OR OLD.workspace_id<>NEW.workspace_id OR OLD.kind<>NEW.kind
     OR NEW.reviewer_id IS NULL OR (NEW.state='closed' AND (OLD.hold_reason IS NOT NULL OR NEW.outcome IS NULL)) THEN
    RAISE EXCEPTION 'Invalid request transition' USING ERRCODE='23514';
  END IF;
  INSERT INTO public.patient_request_events(request_id,workspace_id,reviewer_id,state,hold_reason,review_on,outcome)
    VALUES(NEW.id,NEW.workspace_id,NEW.reviewer_id,NEW.state,NEW.hold_reason,NEW.review_on,NEW.outcome);
  RETURN NEW;
END $$;
CREATE TRIGGER record_review AFTER UPDATE ON patient_data_requests FOR EACH ROW EXECUTE FUNCTION medbook_record_request_review();
CREATE FUNCTION medbook_protect_retained_visit() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
  IF EXISTS (SELECT FROM public.patient_data_requests WHERE workspace_id=OLD.workspace_id AND account_id=OLD.patient_id AND hold_reason IS NOT NULL) THEN
    RAISE EXCEPTION 'The clinic is retaining this appointment diary' USING ERRCODE='23514';
  END IF;
  RETURN OLD;
END $$;
CREATE TRIGGER protect_retained_visit BEFORE DELETE ON appointments FOR EACH ROW EXECUTE FUNCTION medbook_protect_retained_visit();
REVOKE ALL ON FUNCTION medbook_protect_retained_visit(), medbook_record_request_review() FROM PUBLIC;

-- An opening is a private invitation to review a real slot. Joining never reserves capacity.
CREATE TABLE patient_waitlists (
  workspace_id uuid NOT NULL, account_id text NOT NULL, doctor_id text NOT NULL, service_id text NOT NULL,
  joined_at timestamptz NOT NULL DEFAULT statement_timestamp(), until_at timestamptz NOT NULL,
  PRIMARY KEY(workspace_id,account_id,doctor_id,service_id),
  FOREIGN KEY(workspace_id,account_id) REFERENCES accounts,
  FOREIGN KEY(workspace_id,service_id,doctor_id) REFERENCES visit_types(workspace_id,id,doctor_id),
  CHECK(until_at>joined_at AND until_at<=joined_at+interval '31 days')
);
CREATE INDEX waitlists_due ON patient_waitlists(until_at);
ALTER TABLE patient_waitlists ENABLE ROW LEVEL SECURITY;
CREATE POLICY own_waitlist ON patient_waitlists TO medbook_clinic USING (
  (workspace_id,account_id)= (SELECT workspace,account FROM medbook_session_actor() WHERE role='patient'));
GRANT SELECT, INSERT, UPDATE, DELETE ON patient_waitlists TO medbook_clinic;
CREATE POLICY service_waitlist ON patient_waitlists TO medbook_service USING (true);
GRANT SELECT,DELETE ON patient_waitlists TO medbook_service;
CREATE POLICY worker_waitlist ON patient_waitlists TO medbook_worker USING (true);
GRANT SELECT,DELETE ON patient_waitlists TO medbook_worker;
CREATE TABLE waitlist_openings (
  workspace_id uuid NOT NULL, account_id text NOT NULL, doctor_id text NOT NULL, service_id text NOT NULL,
  slot_id bigint NOT NULL, offered_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  PRIMARY KEY(workspace_id,account_id,doctor_id,service_id,slot_id),
  FOREIGN KEY(workspace_id,account_id,doctor_id,service_id) REFERENCES patient_waitlists ON DELETE CASCADE,
  FOREIGN KEY(workspace_id,slot_id) REFERENCES schedule_slots(workspace_id,id)
);
ALTER TABLE waitlist_openings ENABLE ROW LEVEL SECURITY;
CREATE POLICY own_openings ON waitlist_openings TO medbook_clinic USING (
  (workspace_id,account_id)=(SELECT workspace,account FROM medbook_session_actor() WHERE role='patient'));
GRANT SELECT,INSERT ON waitlist_openings TO medbook_clinic;
CREATE POLICY worker_openings ON waitlist_openings TO medbook_worker USING (true);
GRANT SELECT,INSERT ON waitlist_openings TO medbook_worker;
CREATE POLICY service_openings ON waitlist_openings TO medbook_service USING (true);
GRANT SELECT ON waitlist_openings TO medbook_service;
CREATE FUNCTION medbook_finish_waitlist() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
  IF NEW.status IN ('confirmed','pending_review') THEN
    DELETE FROM public.patient_waitlists w USING public.schedule_slots s
    WHERE s.id=NEW.slot_id AND (w.workspace_id,w.account_id,w.doctor_id,w.service_id)=(NEW.workspace_id,NEW.patient_id,s.doctor_id,s.visit_type_id)
      AND s.starts_at<=w.until_at;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION medbook_finish_waitlist() FROM PUBLIC;
CREATE TRIGGER finish_waitlist AFTER INSERT OR UPDATE OF status,slot_id ON appointments
  FOR EACH ROW EXECUTE FUNCTION medbook_finish_waitlist();

CREATE FUNCTION medbook_refresh_waitlists(ws uuid, patient text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
  IF NOT pg_has_role(session_user,'medbook_worker','USAGE') AND NOT EXISTS
    (SELECT FROM public.medbook_session_actor() a WHERE (a.workspace,a.account,a.role)=(ws,patient,'patient')) THEN
    RAISE insufficient_privilege;
  END IF;
  DELETE FROM public.patient_waitlists w WHERE w.until_at<=statement_timestamp()
    AND (ws IS NULL OR w.workspace_id=ws) AND (patient IS NULL OR w.account_id=patient);
  INSERT INTO public.waitlist_openings(workspace_id,account_id,doctor_id,service_id,slot_id)
    SELECT w.workspace_id,w.account_id,w.doctor_id,w.service_id,opening.id
    FROM public.patient_waitlists w JOIN public.accounts a ON (a.workspace_id,a.id)=(w.workspace_id,w.account_id)
    JOIN public.doctors d ON (d.workspace_id,d.id)=(w.workspace_id,w.doctor_id)
    CROSS JOIN LATERAL (SELECT s.id FROM public.schedule_slots s
      WHERE (s.workspace_id,s.doctor_id,s.visit_type_id)=(w.workspace_id,w.doctor_id,w.service_id)
      AND s.published AND s.starts_at>statement_timestamp() AND s.starts_at<=w.until_at
      AND (SELECT o.offered AND o.free FROM public.practice_slot_options o WHERE o.id=s.id)
      ORDER BY s.starts_at LIMIT 1) opening
    WHERE (ws IS NULL OR w.workspace_id=ws) AND (patient IS NULL OR w.account_id=patient)
      AND a.disabled_at IS NULL AND public.medbook_credential_eligible_internal(w.workspace_id,d.clinic_id,d.id)
      AND public.medbook_patient_can_discover_internal(w.workspace_id,w.account_id,d.id)
    ON CONFLICT DO NOTHING;
END $$;
REVOKE ALL ON FUNCTION medbook_refresh_waitlists(uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medbook_refresh_waitlists(uuid,text) TO medbook_clinic,medbook_worker;
REVOKE INSERT ON waitlist_openings FROM medbook_clinic,medbook_worker;
