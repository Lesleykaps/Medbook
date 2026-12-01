CREATE TABLE patient_channel_permissions (
  workspace_id uuid NOT NULL, account_id text NOT NULL, channel text NOT NULL CHECK(channel IN ('sms','whatsapp','marketing')),
  state text NOT NULL CHECK(state IN ('requested','enabled','withdrawn')),phone text, version text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),confirmed_by text,
  PRIMARY KEY(workspace_id,account_id,channel), FOREIGN KEY (workspace_id,account_id) REFERENCES accounts,
  FOREIGN KEY (workspace_id,confirmed_by) REFERENCES accounts,
  CHECK(channel='marketing' OR state='withdrawn' OR phone ~ '^\+263[1-9][0-9]{7,8}$'),
  CHECK(state<>'enabled' OR channel='marketing' OR confirmed_by IS NOT NULL)
);
CREATE TABLE patient_channel_history (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,workspace_id uuid NOT NULL,account_id text NOT NULL,
  channel text NOT NULL,state text NOT NULL,version text NOT NULL,changed_by text NOT NULL,changed_at timestamptz NOT NULL,
  FOREIGN KEY(workspace_id,account_id) REFERENCES accounts
);
ALTER TABLE patient_channel_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE patient_channel_history ENABLE ROW LEVEL SECURITY;
CREATE POLICY own_channels ON patient_channel_permissions FOR SELECT TO medbook_clinic USING (
  workspace_id=(SELECT workspace FROM medbook_session_actor()) AND (account_id=(SELECT account FROM medbook_session_actor()) OR (SELECT role FROM medbook_session_actor())='admin'));
CREATE POLICY own_channel_events ON patient_channel_history FOR SELECT TO medbook_clinic USING (
  workspace_id=(SELECT workspace FROM medbook_session_actor()) AND (account_id=(SELECT account FROM medbook_session_actor()) OR (SELECT role FROM medbook_session_actor())='admin'));
CREATE POLICY worker_channels ON patient_channel_permissions FOR SELECT TO medbook_worker USING (true);
GRANT SELECT ON patient_channel_permissions,patient_channel_history TO medbook_clinic;
GRANT SELECT ON patient_channel_permissions,patient_preferences TO medbook_worker;
CREATE FUNCTION medbook_channel_permission(target text, chan text, command text, expected_phone text DEFAULT NULL) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE who record; number text; next_state text; old public.patient_channel_permissions%ROWTYPE; stamp timestamptz:=clock_timestamp(); verifier text;
BEGIN
  SELECT * INTO who FROM public.medbook_session_actor();
  IF who.role IS NULL OR NOT ((who.role='patient' AND target=who.account AND command IN ('request','withdraw'))
    OR (who.role='admin' AND command='confirm' AND chan IN ('sms','whatsapp'))) THEN RAISE insufficient_privilege; END IF;
  IF chan IS NULL OR chan NOT IN ('sms','whatsapp','marketing') OR command IS NULL THEN RAISE insufficient_privilege; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(who.workspace::text||'/'||target||'/'||chan,0));
  SELECT * INTO old FROM public.patient_channel_permissions WHERE (workspace_id,account_id,channel)=(who.workspace,target,chan);
  SELECT p.phone INTO number FROM public.patient_preferences p JOIN public.accounts a ON (a.workspace_id,a.id)=(p.workspace_id,p.account_id)
    WHERE (p.workspace_id,p.account_id)=(who.workspace,target) AND a.role='patient' AND a.disabled_at IS NULL;
  IF command='withdraw' THEN next_state:='withdrawn'; number:=NULL;
  ELSIF chan='marketing' THEN next_state:='enabled'; number:=NULL;
  ELSIF number IS NULL OR number !~ '^\+263[1-9][0-9]{7,8}$' THEN RAISE EXCEPTION 'Save a valid contact number first';
  ELSIF command='confirm' THEN
    IF old.state IS DISTINCT FROM 'requested' OR old.phone IS DISTINCT FROM number OR expected_phone IS DISTINCT FROM number THEN RAISE EXCEPTION 'Permission has changed'; END IF;
    next_state:='enabled';verifier:=who.account;
  ELSE
    IF old.state='enabled' AND old.phone=number THEN RETURN; END IF;
    next_state:='requested';
  END IF;
  IF old.state=next_state AND old.phone IS NOT DISTINCT FROM number THEN RETURN; END IF;
  INSERT INTO public.patient_channel_permissions(workspace_id,account_id,channel,state,phone,version,updated_at,confirmed_by)
    VALUES(who.workspace,target,chan,next_state,number,'2026-12-v1',stamp,verifier)
    ON CONFLICT(workspace_id,account_id,channel) DO UPDATE SET state=excluded.state,phone=excluded.phone,version=excluded.version,updated_at=excluded.updated_at,confirmed_by=excluded.confirmed_by;
  INSERT INTO public.patient_channel_history(workspace_id,account_id,channel,state,version,changed_by,changed_at)
    VALUES(who.workspace,target,chan,next_state,'2026-12-v1',who.account,stamp);
END $$;
REVOKE ALL ON FUNCTION medbook_channel_permission(text,text,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medbook_channel_permission(text,text,text,text) TO medbook_clinic;
CREATE FUNCTION medbook_withdraw_changed_phone() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
  IF OLD.phone IS DISTINCT FROM NEW.phone THEN
    WITH revoked AS (UPDATE public.patient_channel_permissions SET state='withdrawn',phone=NULL,confirmed_by=NULL,updated_at=clock_timestamp()
      WHERE workspace_id=NEW.workspace_id AND account_id=NEW.account_id AND channel IN ('sms','whatsapp') AND state<>'withdrawn' RETURNING *)
    INSERT INTO public.patient_channel_history(workspace_id,account_id,channel,state,version,changed_by,changed_at)
      SELECT workspace_id,account_id,channel,state,version,account_id,updated_at FROM revoked;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION medbook_withdraw_changed_phone() FROM PUBLIC;
CREATE TRIGGER withdraw_changed_phone AFTER UPDATE OF phone ON patient_preferences FOR EACH ROW EXECUTE FUNCTION medbook_withdraw_changed_phone();
CREATE TABLE mobile_deliveries (
  notice_id uuid NOT NULL REFERENCES appointment_notifications(id),workspace_id uuid NOT NULL REFERENCES workspaces(id),
  channel text NOT NULL CHECK(channel IN ('sms','whatsapp')),state text NOT NULL CHECK(state IN ('dispatching','accepted','delivered','failed','uncertain','suppressed')),
  provider_id text,attempted_at timestamptz NOT NULL DEFAULT statement_timestamp(),checked_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  PRIMARY KEY(notice_id,channel),UNIQUE(provider_id)
);
CREATE INDEX mobile_month_usage ON mobile_deliveries(workspace_id,attempted_at);
ALTER TABLE mobile_deliveries ENABLE ROW LEVEL SECURITY;
CREATE POLICY mobile_staff_read ON mobile_deliveries FOR SELECT TO medbook_clinic USING (
  workspace_id=(SELECT workspace FROM medbook_session_actor()) AND (SELECT role FROM medbook_session_actor())='admin');
CREATE POLICY mobile_worker ON mobile_deliveries TO medbook_worker USING(true);
GRANT SELECT ON mobile_deliveries TO medbook_clinic;
GRANT SELECT,INSERT,UPDATE ON mobile_deliveries TO medbook_worker;
