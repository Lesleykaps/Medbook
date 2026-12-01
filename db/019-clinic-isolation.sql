-- Group privileges are independent of login passwords. The migrator owns the
-- schema. Web and worker connections are non-owner logins with one group each.
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='medbook_clinic') THEN CREATE ROLE medbook_clinic NOLOGIN; END IF;
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='medbook_service') THEN CREATE ROLE medbook_service NOLOGIN; END IF;
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='medbook_worker') THEN CREATE ROLE medbook_worker NOLOGIN; END IF;
END $$;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO medbook_clinic,medbook_service,medbook_worker;

-- The only credential accepted by a policy is the original opaque session
-- bearer. Workspace identifiers and client-provided role names carry no authority.
CREATE FUNCTION medbook_session_actor() RETURNS TABLE(workspace uuid,account text,role text,name text,demo boolean)
LANGUAGE sql STABLE ROWS 1 SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT s.workspace_id,a.id,a.role,a.name,w.demo
  FROM public.sessions s JOIN public.accounts a ON (a.workspace_id,a.id)=(s.workspace_id,s.account_id)
  JOIN public.workspaces w ON w.id=s.workspace_id
  LEFT JOIN public.patient_clinic_memberships m ON (m.workspace_id,m.account_id)=(s.workspace_id,s.account_id)
  LEFT JOIN public.accounts home ON (home.workspace_id,home.id)=(m.login_workspace,m.login_account)
  WHERE s.token_hash=encode(sha256(convert_to(current_setting('medbook.session_token',true),'UTF8')),'hex')
    AND s.expires_at>statement_timestamp() AND a.disabled_at IS NULL
    AND (m.account_id IS NULL OR (a.role='patient' AND home.role='patient' AND home.disabled_at IS NULL))
$$;
REVOKE ALL ON FUNCTION medbook_session_actor() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medbook_session_actor() TO medbook_clinic,medbook_service,medbook_worker;

-- Apply the same boundary to every existing workspace-keyed base relation,
-- including tables that clinic sessions are never granted any privileges on.
DO $$
DECLARE t record; predicate text;
BEGIN
  FOR t IN SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relkind='r' AND (c.relname='workspaces' OR EXISTS(
      SELECT FROM pg_attribute a WHERE a.attrelid=c.oid AND a.attname='workspace_id' AND NOT a.attisdropped))
  LOOP
    predicate := format('%I = (SELECT workspace FROM public.medbook_session_actor())',
      CASE WHEN t.relname='workspaces' THEN 'id' ELSE 'workspace_id' END);
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t.relname);
    EXECUTE format('CREATE POLICY clinic_boundary ON public.%I TO medbook_clinic USING (%s) WITH CHECK (%s)',t.relname,predicate,predicate);
    EXECUTE format('CREATE POLICY trusted_service ON public.%I TO medbook_service USING (true) WITH CHECK (true)',t.relname);
    EXECUTE format('CREATE POLICY background_jobs ON public.%I TO medbook_worker USING (true) WITH CHECK (true)',t.relname);
  END LOOP;
END $$;

-- These three private child tables inherit the boundary of their authoritative parent.
DO $$
DECLARE t text; predicate text;
BEGIN
  FOR t,predicate IN VALUES
    ('billing_invoice_items','EXISTS(SELECT FROM public.billing_invoices i WHERE i.number=invoice_number)'),
    ('billing_checks','EXISTS(SELECT FROM public.billing_proofs p WHERE p.id=proof_id)'),
    ('platform_evidence','EXISTS(SELECT FROM public.platform_verification_cases v WHERE v.id=case_id)')
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
    EXECUTE format('CREATE POLICY clinic_parent ON public.%I TO medbook_clinic USING (%s) WITH CHECK (%s)',t,predicate,predicate);
    EXECUTE format('CREATE POLICY trusted_service ON public.%I TO medbook_service USING (true) WITH CHECK (true)',t);
  END LOOP;
END $$;

-- The patient account at the active clinic owns its visits, preferences,
-- reminders and receipts. Staff authorization inside the practice is also
-- checked by the existing practitioner and branch-specific application rules.
DO $$
DECLARE t text; guard text;
BEGIN
  FOR t,guard IN VALUES
    ('appointments','patient_id=(SELECT account FROM public.medbook_session_actor())'),
    ('clinic_patients','patient_id=(SELECT account FROM public.medbook_session_actor())'),
    ('patient_preferences','account_id=(SELECT account FROM public.medbook_session_actor())'),
    ('patient_preference_history','account_id=(SELECT account FROM public.medbook_session_actor())'),
    ('patient_data_requests','account_id=(SELECT account FROM public.medbook_session_actor())'),
    ('appointment_operations','account_id=(SELECT account FROM public.medbook_session_actor())'),
    ('accounts','role<>''patient'' OR id=(SELECT account FROM public.medbook_session_actor())')
  LOOP
    EXECUTE format('CREATE POLICY patient_owner ON public.%I AS RESTRICTIVE TO medbook_clinic USING ((SELECT role FROM public.medbook_session_actor())<>''patient'' OR (%s))',t,guard);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['payments','payment_attempts','payment_reviews','appointment_agreements','appointment_changes',
    'appointment_notifications','assisted_bookings','reception_change_reasons','practitioner_reservations'] LOOP
    EXECUTE format('CREATE POLICY patient_visit ON public.%1$I AS RESTRICTIVE TO medbook_clinic USING
      ((SELECT role FROM public.medbook_session_actor())<>''patient'' OR EXISTS(SELECT FROM public.appointments a WHERE
      (a.workspace_id,a.reference)=(%1$I.workspace_id,%1$I.reference)))',t);
  END LOOP;
END $$;

-- Basic profile joins and row locks are used by bookings. Identity and grant
-- mutations are limited independently of those reads/locks.
CREATE POLICY account_insert ON accounts AS RESTRICTIVE FOR INSERT TO medbook_clinic WITH CHECK
  ((SELECT role FROM medbook_session_actor())='admin' OR ((SELECT role FROM medbook_session_actor())='receptionist' AND role='patient'));
CREATE POLICY account_update ON accounts AS RESTRICTIVE FOR UPDATE TO medbook_clinic USING (true)
  WITH CHECK ((SELECT role FROM medbook_session_actor())='admin');
CREATE POLICY staff_login ON pilot_logins AS RESTRICTIVE TO medbook_clinic USING
  ((SELECT role FROM medbook_session_actor())='admin' AND EXISTS(SELECT FROM accounts a
   WHERE (a.workspace_id,a.id)=(pilot_logins.workspace_id,pilot_logins.account_id) AND a.role<>'patient'));
CREATE POLICY staff_sessions ON sessions AS RESTRICTIVE TO medbook_clinic USING
  ((SELECT role FROM medbook_session_actor())='admin' AND EXISTS(SELECT FROM accounts a
   WHERE (a.workspace_id,a.id)=(sessions.workspace_id,sessions.account_id) AND a.role<>'patient'));

-- Invoker views enforce base policies even when a caller forgets its WHERE.
ALTER VIEW appointment_detail SET (security_invoker=true);
ALTER VIEW patient_visit_rules SET (security_invoker=true);
ALTER VIEW reception_scope SET (security_invoker=true);
ALTER VIEW billing_subscription_access SET (security_invoker=true);
ALTER VIEW directory_publication_facts SET (security_invoker=true);
ALTER VIEW directory_snapshot_offerings SET (security_invoker=true);
ALTER VIEW published_directory_offerings SET (security_invoker=true);

-- The availability projections need to consider *all* occupied times inside
-- the selected practice. Their exposed rows contain slot data only. The case
-- register similarly joins internal operator data without exposing that table.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['reserved_slots','platform_case_register'] LOOP
    EXECUTE format('ALTER VIEW public.%I RENAME TO %I',t,t||'_internal');
    EXECUTE format('CREATE VIEW public.%I WITH (security_barrier=true) AS SELECT * FROM public.%I
      WHERE (workspace_id=(SELECT workspace FROM public.medbook_session_actor()) %s)
      OR pg_has_role(session_user,''medbook_service'',''USAGE'') OR pg_has_role(session_user,''medbook_worker'',''USAGE'')',
      t,t||'_internal',CASE WHEN t='platform_case_register' THEN 'AND (SELECT role FROM public.medbook_session_actor()) IN (''admin'',''doctor'')' ELSE '' END);
  END LOOP;
END $$;

CREATE VIEW clinic_patient_contacts WITH (security_barrier=true) AS
  SELECT workspace_id,account_id,email,email_verified_at FROM patient_login_scope p
  WHERE pg_has_role(session_user,'medbook_service','USAGE') OR (workspace_id=(SELECT workspace FROM medbook_session_actor())
    AND ((SELECT role FROM medbook_session_actor())<>'patient' OR account_id=(SELECT account FROM medbook_session_actor())));

-- The switcher projects only names and destinations already linked to the
-- authenticated patient. Switching still rotates the session in identity code.
CREATE FUNCTION medbook_my_clinics(ws uuid,acct text) RETURNS TABLE(workspace uuid,name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
  SELECT p.workspace_id,COALESCE(entered.name,visited.name,'My first clinic')
  FROM public.patient_login_scope current_login JOIN public.patient_login_scope p USING(login_workspace,login_account)
  LEFT JOIN public.patient_clinic_memberships m ON (m.workspace_id,m.account_id)=(p.workspace_id,p.account_id)
  LEFT JOIN public.clinics entered ON (entered.workspace_id,entered.id)=(m.workspace_id,m.entry_clinic_id)
  LEFT JOIN LATERAL (SELECT c.name FROM public.clinic_patients cp JOIN public.clinics c
    ON (c.workspace_id,c.id)=(cp.workspace_id,cp.clinic_id) WHERE (cp.workspace_id,cp.patient_id)=(p.workspace_id,p.account_id)
    ORDER BY c.name LIMIT 1) visited ON true
  WHERE (current_login.workspace_id,current_login.account_id)=(ws,acct) AND (pg_has_role(session_user,'medbook_service','USAGE')
    OR EXISTS(SELECT FROM public.medbook_session_actor() a WHERE a.workspace=ws AND a.account=acct AND a.role='patient'))
  ORDER BY 2,1
$$;
CREATE FUNCTION medbook_is_billing_reviewer(ws uuid,acct text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
  SELECT EXISTS(SELECT FROM public.billing_reviewers g WHERE (g.reviewer_workspace,g.reviewer_account)=(ws,acct)
    AND (pg_has_role(session_user,'medbook_service','USAGE') OR EXISTS(SELECT FROM public.medbook_session_actor() a
      WHERE (a.workspace,a.account)=(ws,acct) AND a.role='admin')))
$$;
REVOKE ALL ON FUNCTION medbook_my_clinics(uuid,text),medbook_is_billing_reviewer(uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medbook_my_clinics(uuid,text),medbook_is_billing_reviewer(uuid,text) TO medbook_clinic,medbook_service;

-- Authoritative helper queries can inspect a linked credential or the whole
-- diary, but the caller cannot select which private workspace they execute in.
CREATE FUNCTION medbook_can_access_workspace(ws uuid) RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT pg_has_role(session_user,'medbook_service','USAGE') OR pg_has_role(session_user,'medbook_worker','USAGE')
     OR ws=(SELECT workspace FROM public.medbook_session_actor())
$$;
-- Keep the original function OID: stored view definitions already depend on it.
DO $$ BEGIN
  EXECUTE replace(pg_get_functiondef('public.medbook_credential_eligible(uuid,text,text)'::regprocedure),
    'FUNCTION public.medbook_credential_eligible(', 'FUNCTION public.medbook_credential_eligible_internal(');
END $$;
CREATE OR REPLACE FUNCTION medbook_credential_eligible(ws uuid,loc text,offering text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
  SELECT CASE WHEN public.medbook_can_access_workspace(ws) THEN public.medbook_credential_eligible_internal(ws,loc,offering) ELSE false END
$$;
ALTER FUNCTION medbook_patient_can_discover(uuid,text,text) RENAME TO medbook_patient_can_discover_internal;
CREATE FUNCTION medbook_patient_can_discover(ws uuid,patient text,offering text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
  SELECT CASE WHEN pg_has_role(session_user,'medbook_service','USAGE') OR EXISTS(
    SELECT FROM public.medbook_session_actor() a WHERE a.workspace=ws AND (a.role<>'patient' OR a.account=patient))
    THEN public.medbook_patient_can_discover_internal(ws,patient,offering) ELSE false END
$$;
ALTER FUNCTION medbook_expire_holds(uuid,bigint) RENAME TO medbook_expire_holds_internal;
CREATE FUNCTION medbook_expire_holds(ws uuid DEFAULT NULL,slot bigint DEFAULT NULL) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
  IF public.medbook_can_access_workspace(ws) THEN PERFORM public.medbook_expire_holds_internal(ws,slot); END IF;
END $$;
ALTER FUNCTION medbook_roll_calendars(uuid,text) RENAME TO medbook_roll_calendars_internal;
CREATE FUNCTION medbook_roll_calendars(ws uuid DEFAULT NULL,clinician text DEFAULT NULL) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
  IF public.medbook_can_access_workspace(ws) THEN PERFORM public.medbook_roll_calendars_internal(ws,clinician); END IF;
END $$;
REVOKE EXECUTE ON FUNCTION medbook_credential_eligible_internal(uuid,text,text),medbook_patient_can_discover_internal(uuid,text,text),
  medbook_expire_holds_internal(uuid,bigint),medbook_roll_calendars_internal(uuid,text) FROM PUBLIC;
CREATE OR REPLACE VIEW published_directory_offerings WITH (security_invoker=true) AS
SELECT p.* FROM directory_snapshot_offerings p JOIN doctors d ON (d.workspace_id,d.id)=(p.workspace_id,p.doctor_id)
WHERE medbook_credential_eligible(p.workspace_id,d.clinic_id,p.doctor_id);

-- Patients need occupied intervals to avoid conflicts. Expose only the time
-- range and practitioner; the appointment and patient stay behind their policies.
CREATE VIEW clinic_occupied_intervals WITH (security_barrier=true) AS
  SELECT workspace_id,practitioner_id,occupied,hold_until FROM practitioner_reservations
  WHERE workspace_id=(SELECT workspace FROM medbook_session_actor())
    OR pg_has_role(session_user,'medbook_service','USAGE') OR pg_has_role(session_user,'medbook_worker','USAGE');
CREATE OR REPLACE VIEW practice_slot_options WITH (security_invoker=true) AS
WITH practitioners AS MATERIALIZED (
  SELECT d.workspace_id,d.id,d.practitioner_id,
    a.disabled_at IS NULL AND medbook_credential_eligible(d.workspace_id,d.clinic_id,d.id) AS cleared
  FROM doctors d JOIN accounts a ON (a.workspace_id,a.id)=(d.workspace_id,d.practitioner_id)
)
SELECT s.id,s.workspace_id,s.doctor_id,s.visit_type_id,s.starts_at,d.practitioner_id,
       (w.eligible AND NOT s.blocked) AS offered,
       NOT EXISTS(SELECT FROM clinic_occupied_intervals r WHERE r.workspace_id=s.workspace_id
        AND r.practitioner_id=d.practitioner_id AND (r.hold_until IS NULL OR r.hold_until>now())
        AND r.occupied && tstzrange(s.starts_at,s.starts_at+make_interval(mins=>v.minutes+COALESCE(c.buffer_minutes,0)),'[)')) AS free,
       w.eligible,s.published
FROM schedule_slots s JOIN practitioners d ON (d.workspace_id,d.id)=(s.workspace_id,s.doctor_id)
JOIN visit_types v ON (v.workspace_id,v.id)=(s.workspace_id,s.visit_type_id)
LEFT JOIN doctor_calendars c ON (c.workspace_id,c.doctor_id)=(s.workspace_id,s.doctor_id)
CROSS JOIN LATERAL (SELECT s.published AND d.cleared
  AND s.starts_at>now()+make_interval(mins=>COALESCE(c.lead_minutes,0))
  AND (s.starts_at AT TIME ZONE 'Africa/Harare')::date <= (now() AT TIME ZONE 'Africa/Harare')::date+COALESCE(c.horizon_days,28) AS eligible) w;

ALTER FUNCTION medbook_move_option(uuid,text,bigint) RENAME TO medbook_move_option_internal;
CREATE FUNCTION medbook_move_option(ws uuid,ref text,destination bigint) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
  SELECT CASE WHEN pg_has_role(session_user,'medbook_service','USAGE') OR EXISTS (
    SELECT FROM public.medbook_session_actor() a JOIN public.appointments ap ON ap.workspace_id=a.workspace
      WHERE ap.workspace_id=ws AND ap.reference=ref AND (a.role<>'patient' OR ap.patient_id=a.account))
    THEN public.medbook_move_option_internal(ws,ref,destination) ELSE false END
$$;
REVOKE ALL ON FUNCTION medbook_move_option_internal(uuid,text,bigint) FROM PUBLIC;
REVOKE ALL ON FUNCTION medbook_can_access_workspace(uuid),medbook_credential_eligible(uuid,text,text),
  medbook_patient_can_discover(uuid,text,text),medbook_move_option(uuid,text,bigint),
  medbook_expire_holds(uuid,bigint),medbook_roll_calendars(uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medbook_can_access_workspace(uuid),medbook_credential_eligible(uuid,text,text),
  medbook_patient_can_discover(uuid,text,text),medbook_move_option(uuid,text,bigint),
  medbook_expire_holds(uuid,bigint),medbook_roll_calendars(uuid,text) TO medbook_clinic,medbook_service,medbook_worker;

-- These logins never own the tables or receive schema, role-management,
-- TRUNCATE, REFERENCES, trigger-creation or sequence-reset privileges.
GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA public TO medbook_service;
REVOKE ALL ON medbook_migrations FROM medbook_service;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO medbook_service;
GRANT SELECT,INSERT,UPDATE,DELETE ON appointments,payments,payment_attempts,payment_reviews,
  appointment_agreements,appointment_changes,appointment_notifications,appointment_operations,
  practitioner_reservations,clinic_patients,assisted_bookings,reception_change_reasons,patient_preferences,
  patient_preference_history,patient_data_requests,notification_followups,notification_escalations,
  clinic_change_policies,clinic_intake_options,clinic_reminder_settings,clinics,doctors,doctor_profiles,
  visit_types,doctor_calendars,schedule_slots,weekly_hours,doctor_days_off,exceptional_hours,
  ownership_transfers,practice_owners,reception_assignments,practice_subscriptions,billing_invoices,
  billing_invoice_requests,billing_invoice_items,billing_proofs,provider_onboarding TO medbook_clinic;
GRANT SELECT,INSERT,UPDATE ON accounts TO medbook_clinic;
GRANT SELECT,UPDATE(id) ON workspaces TO medbook_clinic;
GRANT SELECT,INSERT ON practice_audit,billing_events,platform_audit_events,platform_support_cases,platform_verification_history TO medbook_clinic;
GRANT SELECT,INSERT,UPDATE ON platform_verification_cases,platform_evidence TO medbook_clinic;
GRANT SELECT,UPDATE(withdrawn_at) ON clinic_publications,provider_publications TO medbook_clinic;
GRANT SELECT ON appointment_detail,patient_visit_rules,reception_scope,reserved_slots,practice_slot_options,clinic_occupied_intervals,
  directory_publication_facts,directory_snapshot_offerings,published_directory_offerings,platform_case_register,
  billing_subscription_access,billing_plan_versions,billing_plan_catalog,billing_receipts,billing_checks,clinic_patient_contacts TO medbook_clinic;
GRANT SELECT(workspace_id,account_id,email,invite_expires_at), INSERT(workspace_id,account_id,email),
  UPDATE(invite_hash,invite_expires_at) ON pilot_logins TO medbook_clinic;
GRANT SELECT(workspace_id,account_id),DELETE ON sessions TO medbook_clinic;
GRANT USAGE ON SEQUENCE schedule_slots_id_seq,appointment_changes_id_seq,patient_preference_history_id_seq,
  practice_audit_id_seq,billing_events_id_seq,billing_invoice_seq TO medbook_clinic;

-- The worker handles committed rows across practices. It cannot administer
-- credentials, assignments, clinic publications or export the clinical diary.
GRANT SELECT ON accounts,workspaces,clinics,doctors,visit_types,doctor_profiles,clinic_reminder_settings,
  doctor_calendars,schedule_slots,appointments,payments,payment_attempts,appointment_notifications,
  payment_reviews,patient_visit_rules,reserved_slots,practitioner_reservations,clinic_change_policies,
  appointment_agreements,clinic_patients TO medbook_worker;
GRANT UPDATE ON appointments,payments,payment_attempts,appointment_notifications TO medbook_worker;
GRANT INSERT,UPDATE,DELETE ON practitioner_reservations TO medbook_worker;
GRANT INSERT ON appointment_notifications,appointment_changes,payment_reviews TO medbook_worker;
GRANT USAGE ON SEQUENCE appointment_changes_id_seq TO medbook_worker;

CREATE FUNCTION medbook_has_verification_reviewer(ws uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
  SELECT EXISTS(SELECT FROM public.platform_operator_grants g JOIN public.platform_operators o ON o.id=g.operator_id
    WHERE g.workspace_id=ws AND g.role='verification' AND o.disabled_at IS NULL
    AND (pg_has_role(session_user,'medbook_service','USAGE') OR EXISTS(SELECT FROM public.medbook_session_actor() a
      WHERE a.workspace=ws AND a.role='admin')))
$$;
REVOKE ALL ON FUNCTION medbook_has_verification_reviewer(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medbook_has_verification_reviewer(uuid) TO medbook_clinic,medbook_service;

CREATE FUNCTION medbook_staff_activated(ws uuid, acct text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
  SELECT EXISTS(SELECT FROM public.pilot_logins l JOIN public.accounts staff ON (staff.workspace_id,staff.id)=(l.workspace_id,l.account_id)
    WHERE (l.workspace_id,l.account_id)=(ws,acct) AND staff.role<>'patient' AND l.password_hash IS NOT NULL
    AND (pg_has_role(session_user,'medbook_service','USAGE') OR EXISTS(SELECT FROM public.medbook_session_actor() a
      WHERE a.workspace=ws AND a.role='admin')))
$$;
REVOKE ALL ON FUNCTION medbook_staff_activated(uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medbook_staff_activated(uuid,text) TO medbook_clinic,medbook_service;

DO $$
DECLARE t text; staff text := '(SELECT role FROM public.medbook_session_actor()) <> ''patient''';
BEGIN
  FOREACH t IN ARRAY ARRAY['ownership_transfers','practice_subscriptions','billing_invoices','billing_invoice_items',
    'billing_invoice_requests','billing_proofs','billing_receipts','billing_checks','billing_events','provider_onboarding',
    'platform_evidence','platform_verification_cases','platform_verification_history','notification_escalations','notification_followups',
    'practice_audit'] LOOP
    EXECUTE format('CREATE POLICY staff_records ON public.%I AS RESTRICTIVE TO medbook_clinic USING (%s)',t,staff);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['clinics','doctors','doctor_profiles','visit_types','doctor_calendars','schedule_slots',
    'weekly_hours','doctor_days_off','exceptional_hours','reception_assignments','practice_owners','clinic_change_policies',
    'clinic_intake_options','clinic_reminder_settings','clinic_publications','provider_publications'] LOOP
    EXECUTE format('CREATE POLICY staff_insert ON public.%I AS RESTRICTIVE FOR INSERT TO medbook_clinic WITH CHECK (%s)',t,staff);
    -- Allow SELECT FOR SHARE on schedule/catalogue rows, but only staff can write new values.
    EXECUTE format('CREATE POLICY staff_update ON public.%I AS RESTRICTIVE FOR UPDATE TO medbook_clinic USING (true) WITH CHECK (%s)',t,staff);
    EXECUTE format('CREATE POLICY staff_delete ON public.%I AS RESTRICTIVE FOR DELETE TO medbook_clinic USING (%s)',t,staff);
  END LOOP;
END $$;

CREATE POLICY personal_case ON platform_support_cases AS RESTRICTIVE TO medbook_clinic
  USING ((SELECT role FROM medbook_session_actor())<>'patient' OR opened_by=(SELECT account FROM medbook_session_actor()));
CREATE POLICY personal_support_audit ON platform_audit_events AS RESTRICTIVE TO medbook_clinic
  USING ((SELECT role FROM medbook_session_actor())<>'patient' OR (operator_id IS NULL AND action='support.opened'
    AND EXISTS(SELECT FROM platform_support_cases s WHERE s.workspace_id=platform_audit_events.workspace_id AND s.id::text=target)));
