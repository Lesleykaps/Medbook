-- Review policy is operational. Each appointment retains the terms it was requested under.
ALTER TABLE doctor_calendars ADD COLUMN booking_mode text NOT NULL DEFAULT 'instant' CHECK (booking_mode IN ('instant','request'));
ALTER TABLE clinics ADD COLUMN request_hours integer NOT NULL DEFAULT 24 CHECK (request_hours BETWEEN 1 AND 72);
ALTER TABLE appointments
  DROP CONSTRAINT appointments_status_check,
  ADD CHECK (status IN ('confirmed','cancelled','awaiting_payment','expired','checked_in','completed','no_show','pending_review','declined','request_expired')),
  ADD COLUMN request_deadline timestamptz,
  ADD COLUMN request_window_hours integer CHECK (request_window_hours BETWEEN 1 AND 72),
  ADD COLUMN reviewed_by text,
  ADD COLUMN reviewed_at timestamptz,
  ADD COLUMN decline_reason text CHECK (decline_reason IN ('schedule_conflict','service_unavailable','contact_clinic')),
  ADD FOREIGN KEY (workspace_id,reviewed_by) REFERENCES accounts(workspace_id,id),
  ADD CHECK ((request_deadline IS NULL)=(request_window_hours IS NULL)),
  ADD CHECK (status NOT IN ('pending_review','declined','request_expired') OR request_deadline IS NOT NULL),
  ADD CHECK (status<>'pending_review' OR (hold_until IS NOT NULL AND hold_until=request_deadline)),
  ADD CHECK ((reviewed_by IS NULL)=(reviewed_at IS NULL)),
  ADD CHECK ((decline_reason IS NOT NULL)=(status='declined')),
  ADD CHECK (status<>'declined' OR reviewed_at IS NOT NULL);
ALTER TABLE payments DROP CONSTRAINT payment_kind_and_state,
  ADD CONSTRAINT payment_kind_and_state CHECK (
    (method='clinic' AND mode='clinic' AND current_attempt IS NULL AND status IN ('not_due','due','void'))
    OR (method IN ('ecocash','onemoney') AND mode IN ('simulator','paynow-test')
        AND current_attempt IS NOT NULL AND status IN ('pending','paid','failed','refunded'))
  );
DROP INDEX active_appointment_per_slot;
CREATE UNIQUE INDEX active_appointment_per_slot ON appointments(slot_id)
 WHERE status IN ('confirmed','checked_in','completed','no_show','awaiting_payment','pending_review');
DROP INDEX expiring_holds;
CREATE INDEX expiring_holds ON appointments(hold_until) WHERE status IN ('awaiting_payment','pending_review');
CREATE OR REPLACE VIEW reserved_slots AS SELECT workspace_id,slot_id FROM appointments
 WHERE status IN ('confirmed','checked_in','completed','no_show')
 OR (status IN ('awaiting_payment','pending_review') AND hold_until>now());

-- A system expiry must not borrow the identity of a patient making a different booking.
CREATE OR REPLACE FUNCTION medbook_expire_holds(ws uuid DEFAULT NULL, slot bigint DEFAULT NULL)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE previous_actor text := current_setting('medbook.change_actor',true);
BEGIN
 PERFORM set_config('medbook.change_actor','',true);
 UPDATE appointments SET status=CASE status WHEN 'pending_review' THEN 'request_expired' ELSE 'expired' END,
  revision=revision+CASE status WHEN 'pending_review' THEN 1 ELSE 0 END
 WHERE status IN ('awaiting_payment','pending_review') AND hold_until<=clock_timestamp()
  AND (ws IS NULL OR workspace_id=ws) AND (slot IS NULL OR slot_id=slot);
 PERFORM set_config('medbook.change_actor',coalesce(previous_actor,''),true);
END $$;

-- Individual onboarding records the original practitioner's account in immutable practice audit.
-- A later transfer of practice ownership cannot transfer the right to approve that clinician's requests.
CREATE FUNCTION medbook_request_reviewer(ws uuid, clinician text, account text) RETURNS boolean STABLE LANGUAGE sql AS $$
 SELECT EXISTS(SELECT FROM accounts a WHERE a.workspace_id=ws AND a.id=account AND a.disabled_at IS NULL AND (
   (a.role='doctor' AND clinician=a.id) OR
   (a.role='admin' AND EXISTS(SELECT FROM provider_onboarding o JOIN practice_audit h ON h.workspace_id=o.workspace_id
      WHERE o.workspace_id=ws AND o.kind='individual' AND o.doctor_id=clinician AND h.event='onboarding_profile_created'
      AND h.target=clinician AND h.actor_id=a.id AND EXISTS(SELECT FROM practice_owners owner WHERE owner.workspace_id=ws AND owner.account_id=a.id)))))
$$;

CREATE OR REPLACE FUNCTION medbook_occupy_practitioner() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE sl record; duration integer; buffer integer;
BEGIN
 IF NEW.status IN ('cancelled','expired','declined','request_expired') OR (NEW.status IN ('awaiting_payment','pending_review') AND NEW.hold_until<=now()) THEN
    DELETE FROM practitioner_reservations WHERE workspace_id=NEW.workspace_id AND reference=NEW.reference; RETURN NEW;
 END IF;
 IF TG_OP='UPDATE' AND OLD.slot_id=NEW.slot_id AND OLD.status=NEW.status AND OLD.hold_until IS NOT DISTINCT FROM NEW.hold_until THEN RETURN NEW; END IF;
 SELECT s.starts_at,d.practitioner_id,v.minutes,COALESCE(c.buffer_minutes,0) buffer INTO STRICT sl FROM schedule_slots s
 JOIN doctors d ON (d.workspace_id,d.id)=(s.workspace_id,s.doctor_id)
 JOIN visit_types v ON (v.workspace_id,v.id)=(s.workspace_id,s.visit_type_id)
 LEFT JOIN doctor_calendars c ON (c.workspace_id,c.doctor_id)=(d.workspace_id,d.id) WHERE s.id=NEW.slot_id;
 SELECT r.minutes,r.buffer_minutes INTO duration,buffer FROM practitioner_reservations r WHERE r.workspace_id=NEW.workspace_id AND r.reference=NEW.reference;
 duration:=COALESCE(duration,sl.minutes); buffer:=COALESCE(buffer,sl.buffer);
 INSERT INTO practitioner_reservations VALUES(NEW.workspace_id,NEW.reference,sl.practitioner_id,
   tstzrange(sl.starts_at,sl.starts_at+make_interval(mins=>duration+buffer),'[)'),duration,buffer,CASE WHEN NEW.status IN ('awaiting_payment','pending_review') THEN NEW.hold_until END)
 ON CONFLICT(workspace_id,reference) DO UPDATE SET occupied=excluded.occupied,hold_until=excluded.hold_until;
 RETURN NEW;
END $$;

-- Only an approval makes the snapshotted fee payable. Release and payment agree in the same transaction.
CREATE FUNCTION medbook_resolve_request_payment() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 UPDATE payments SET status=CASE WHEN NEW.status='confirmed' THEN 'due' ELSE 'void' END
 WHERE workspace_id=NEW.workspace_id AND reference=NEW.reference AND method='clinic' AND status='not_due';
 RETURN NEW;
END $$;
CREATE TRIGGER resolve_request_payment AFTER UPDATE OF status ON appointments FOR EACH ROW
 WHEN (OLD.status='pending_review' AND OLD.status<>NEW.status) EXECUTE FUNCTION medbook_resolve_request_payment();

ALTER TABLE appointment_notifications DROP CONSTRAINT appointment_notifications_kind_check,
 ADD CHECK (kind IN ('confirmation','reschedule','reminder','cancellation','request_received','request_declined','request_expired','request_withdrawn'));

CREATE FUNCTION medbook_current_notice(kind text, state text, visit_time timestamptz, deadline timestamptz)
RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT CASE kind
   WHEN 'request_received' THEN state='pending_review' AND deadline>statement_timestamp()
   WHEN 'request_declined' THEN state='declined'
   WHEN 'request_expired' THEN state='request_expired'
   WHEN 'request_withdrawn' THEN state='cancelled'
   WHEN 'cancellation' THEN state='cancelled'
   ELSE state='confirmed' AND visit_time>statement_timestamp() END
$$;

CREATE OR REPLACE FUNCTION medbook_visit_notifications() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE event_kind text; visit_time timestamptz; stamp timestamptz := clock_timestamp(); before_day boolean; before_two boolean;
BEGIN
  IF TG_OP='UPDATE' THEN
    IF (NEW.slot_id,NEW.status)=(OLD.slot_id,OLD.status) THEN RETURN NEW; END IF;
    UPDATE appointment_notifications SET status='suppressed',updated_at=stamp
      WHERE workspace_id=NEW.workspace_id AND reference=NEW.reference AND status IN ('scheduled','sending');
  END IF;
  IF NEW.status='confirmed' THEN
    event_kind := CASE WHEN TG_OP='UPDATE' AND OLD.slot_id<>NEW.slot_id THEN 'reschedule' ELSE 'confirmation' END;
  ELSIF NEW.status='pending_review' THEN event_kind := 'request_received';
  ELSIF NEW.status='declined' THEN event_kind := 'request_declined';
  ELSIF NEW.status='request_expired' THEN event_kind := 'request_expired';
  ELSIF TG_OP='UPDATE' AND NEW.status='cancelled' AND OLD.status='pending_review' THEN event_kind := 'request_withdrawn';
  ELSIF TG_OP='UPDATE' AND NEW.status='cancelled' AND OLD.status='confirmed' THEN event_kind := 'cancellation';
  ELSE RETURN NEW;
  END IF;
  SELECT s.starts_at,COALESCE(r.day_before,true),COALESCE(r.two_hours,false) INTO STRICT visit_time,before_day,before_two
  FROM schedule_slots s JOIN doctors d ON (d.workspace_id,d.id)=(s.workspace_id,s.doctor_id)
  LEFT JOIN clinic_reminder_settings r ON (r.workspace_id,r.clinic_id)=(d.workspace_id,d.clinic_id) WHERE s.id=NEW.slot_id;
  INSERT INTO appointment_notifications(workspace_id,reference,revision,kind,channel,lead_minutes,visit_at,due_at,status,updated_at)
    SELECT NEW.workspace_id,NEW.reference,NEW.revision,event.kind,channel,event.lead,visit_time,event.due,
      CASE WHEN channel='in_app' AND event.lead=0 THEN 'delivered' ELSE 'scheduled' END,stamp
    FROM (VALUES (event_kind,0,stamp,true),('reminder',1440,visit_time-interval '24 hours',before_day),
                 ('reminder',120,visit_time-interval '2 hours',before_two)) AS event(kind,lead,due,enabled)
    CROSS JOIN (VALUES ('in_app'),('email')) AS channels(channel)
    WHERE event.enabled AND (channel='in_app' OR NEW.notification_email IS NOT NULL)
      AND (event.lead=0 OR (NEW.status='confirmed' AND event.due>stamp)) ON CONFLICT DO NOTHING;
  RETURN NEW;
END $$;

CREATE FUNCTION medbook_keep_request_terms() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF (NEW.request_deadline,NEW.request_window_hours) IS DISTINCT FROM (OLD.request_deadline,OLD.request_window_hours)
   OR (OLD.reviewed_at IS NOT NULL AND (NEW.reviewed_by,NEW.reviewed_at,NEW.decline_reason)
       IS DISTINCT FROM (OLD.reviewed_by,OLD.reviewed_at,OLD.decline_reason)) THEN
   RAISE EXCEPTION 'The recorded request terms and decision are immutable.' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER keep_request_terms BEFORE UPDATE OF request_deadline,request_window_hours,reviewed_by,reviewed_at,decline_reason
 ON appointments FOR EACH ROW EXECUTE FUNCTION medbook_keep_request_terms();

-- A shorter service or changed hours must still fit the originally reserved visit.
CREATE FUNCTION medbook_reserved_time_fits(ws uuid,ref text,destination bigint) RETURNS boolean STABLE LANGUAGE sql AS $$
 SELECT EXISTS(SELECT FROM practitioner_reservations r JOIN schedule_slots s ON s.workspace_id=r.workspace_id
 CROSS JOIN LATERAL (SELECT (s.starts_at AT TIME ZONE 'Africa/Harare')::date AS day,
   extract(hour FROM s.starts_at AT TIME ZONE 'Africa/Harare')::int*60+extract(minute FROM s.starts_at AT TIME ZONE 'Africa/Harare')::int AS minute) t
 WHERE r.workspace_id=ws AND r.reference=ref AND s.id=destination
 AND EXISTS(SELECT FROM (
 SELECT start_minute,end_minute FROM exceptional_hours x WHERE x.workspace_id=ws AND x.doctor_id=s.doctor_id AND x.day=t.day
 UNION ALL SELECT start_minute,end_minute FROM weekly_hours h WHERE h.workspace_id=ws AND h.doctor_id=s.doctor_id AND h.weekday=extract(isodow FROM t.day)
 AND NOT EXISTS(SELECT FROM exceptional_hours x WHERE x.workspace_id=ws AND x.doctor_id=s.doctor_id AND x.day=t.day)) hours
 WHERE t.minute>=hours.start_minute AND t.minute+r.minutes<=hours.end_minute)
 AND NOT EXISTS(SELECT FROM schedule_slots held WHERE held.workspace_id=ws AND held.doctor_id=s.doctor_id AND held.published AND held.blocked AND
 held.starts_at>=s.starts_at AND held.starts_at<s.starts_at+make_interval(mins=>r.minutes)))
$$;

CREATE OR REPLACE FUNCTION medbook_move_option(ws uuid,ref text,destination bigint) RETURNS boolean STABLE LANGUAGE sql AS $$
 SELECT EXISTS(SELECT FROM appointments ap JOIN practitioner_reservations r ON (r.workspace_id,r.reference)=(ap.workspace_id,ap.reference)
 JOIN schedule_slots src ON src.id=ap.slot_id JOIN schedule_slots s ON (s.workspace_id,s.doctor_id,s.visit_type_id)=(src.workspace_id,src.doctor_id,src.visit_type_id)
 JOIN practice_slot_options o ON o.id=s.id
 WHERE ap.workspace_id=ws AND ap.reference=ref AND ap.status='confirmed' AND s.id=destination AND ap.slot_id<>destination AND o.offered
 AND medbook_reserved_time_fits(ws,ref,destination)
 AND NOT EXISTS(SELECT FROM practitioner_reservations other WHERE other.workspace_id=ws AND other.practitioner_id=r.practitioner_id AND other.reference<>ref
 AND (other.hold_until IS NULL OR other.hold_until>now()) AND other.occupied && tstzrange(s.starts_at,s.starts_at+make_interval(mins=>r.minutes+r.buffer_minutes),'[)'))
)
$$;

CREATE FUNCTION medbook_guard_request_decision() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE actor text := nullif(current_setting('medbook.change_actor',true),''); service record;
BEGIN
 IF (NEW.status='pending_review' AND OLD.status<>'pending_review')
   OR (OLD.status='pending_review' AND NEW.slot_id<>OLD.slot_id)
   OR (OLD.request_deadline IS NOT NULL AND OLD.status IN ('declined','request_expired','cancelled')
       AND (OLD.status,OLD.slot_id)<>(NEW.status,NEW.slot_id)) THEN
   RAISE EXCEPTION 'This request is closed or its time is already reserved.' USING ERRCODE='MB001';
 END IF;
 IF OLD.status<>'pending_review' OR NEW.status=OLD.status THEN RETURN NEW; END IF;
 IF NEW.status NOT IN ('confirmed','declined','request_expired','cancelled') THEN
   RAISE EXCEPTION 'This request cannot be changed.' USING ERRCODE='MB001';
 END IF;
 IF NEW.status='request_expired' THEN
   IF OLD.request_deadline>clock_timestamp() THEN RAISE EXCEPTION 'The request is still open.' USING ERRCODE='MB001'; END IF;
   RETURN NEW;
 END IF;
 IF OLD.request_deadline<=clock_timestamp() THEN
   RAISE EXCEPTION 'The review deadline passed. Refresh the appointment.' USING ERRCODE='MB001';
 END IF;
 IF NEW.status='cancelled' THEN
   IF actor IS DISTINCT FROM OLD.patient_id THEN RAISE EXCEPTION 'Patient access required.' USING ERRCODE='MB001'; END IF;
   RETURN NEW;
 END IF;
 PERFORM pg_advisory_xact_lock_shared(hashtextextended('medbook:credential:'||NEW.workspace_id::text,0));
 SELECT s.starts_at,s.published,s.blocked,d.practitioner_id,d.clinic_id,d.id,a.disabled_at INTO STRICT service
 FROM schedule_slots s JOIN doctors d ON (d.workspace_id,d.id)=(s.workspace_id,s.doctor_id)
 JOIN accounts a ON (a.workspace_id,a.id)=(d.workspace_id,d.practitioner_id)
 WHERE s.id=NEW.slot_id FOR SHARE OF s,a;
 IF actor IS NULL OR NOT medbook_request_reviewer(NEW.workspace_id,service.practitioner_id,actor) THEN
   RAISE EXCEPTION 'Assigned practitioner access required.' USING ERRCODE='MB001';
 END IF;
 IF NEW.status='confirmed' AND (NOT service.published OR service.blocked OR service.disabled_at IS NOT NULL OR
   NOT medbook_reserved_time_fits(NEW.workspace_id,NEW.reference,NEW.slot_id) OR
   NOT medbook_credential_eligible(NEW.workspace_id,service.clinic_id,service.id)) THEN
   RAISE EXCEPTION 'This visit can no longer be approved. Decline the request or review availability.' USING ERRCODE='MB001';
 END IF;
 IF OLD.request_deadline<=clock_timestamp() THEN
   RAISE EXCEPTION 'The review deadline passed. Refresh the appointment.' USING ERRCODE='MB001';
 END IF;
 NEW.reviewed_by:=actor; NEW.reviewed_at:=clock_timestamp(); NEW.hold_until:=NULL;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_request_decision BEFORE UPDATE OF status,slot_id ON appointments FOR EACH ROW EXECUTE FUNCTION medbook_guard_request_decision();
