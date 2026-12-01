-- An offering stays attached to its branch and retains its historical doctor ID.
-- The named practitioner's identity is shared by all of their branch offerings.
CREATE EXTENSION IF NOT EXISTS btree_gist;
ALTER TABLE accounts ADD COLUMN disabled_at timestamptz;
ALTER TABLE doctors ADD COLUMN practitioner_id text;
UPDATE doctors SET practitioner_id=id;
ALTER TABLE doctors ALTER COLUMN practitioner_id SET NOT NULL;
ALTER TABLE doctors ADD FOREIGN KEY(workspace_id,practitioner_id) REFERENCES accounts;
CREATE INDEX doctors_by_practitioner ON doctors(workspace_id,practitioner_id,clinic_id);
CREATE FUNCTION medbook_practitioner_identity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.practitioner_id := COALESCE(NEW.practitioner_id,NEW.id);
  IF TG_OP='UPDATE' AND (OLD.practitioner_id,OLD.clinic_id) IS DISTINCT FROM (NEW.practitioner_id,NEW.clinic_id) THEN
    RAISE EXCEPTION 'Create a branch offering to change its assigned practitioner or facility';
  END IF;
  IF NOT EXISTS (SELECT FROM accounts WHERE workspace_id=NEW.workspace_id AND id=NEW.practitioner_id AND role='doctor') THEN
    RAISE EXCEPTION 'Unknown practitioner';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER practitioner_identity BEFORE INSERT OR UPDATE ON doctors FOR EACH ROW EXECUTE FUNCTION medbook_practitioner_identity();
CREATE OR REPLACE VIEW reception_scope AS
 SELECT r.workspace_id,r.account_id,r.clinic_id FROM reception_assignments r JOIN accounts a
 ON (a.workspace_id,a.id)=(r.workspace_id,r.account_id) WHERE a.role='receptionist' AND a.disabled_at IS NULL;

CREATE TABLE practice_owners (
 workspace_id uuid PRIMARY KEY REFERENCES workspaces, account_id text NOT NULL,
 FOREIGN KEY(workspace_id,account_id) REFERENCES accounts
);
CREATE TABLE ownership_transfers (
 workspace_id uuid PRIMARY KEY REFERENCES practice_owners, proposed_by text NOT NULL, nominee text NOT NULL,
 expires_at timestamptz NOT NULL DEFAULT now()+interval '7 days',
 FOREIGN KEY(workspace_id,proposed_by) REFERENCES accounts, FOREIGN KEY(workspace_id,nominee) REFERENCES accounts,
 CHECK (nominee<>proposed_by)
);
CREATE FUNCTION medbook_guard_owner() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Transfer practice ownership first' USING ERRCODE='23514'; END IF;
 IF NOT EXISTS(SELECT FROM accounts WHERE workspace_id=NEW.workspace_id AND id=NEW.account_id AND role='admin' AND disabled_at IS NULL) THEN RAISE EXCEPTION 'Owner must be an active manager' USING ERRCODE='23514'; END IF;
 IF TG_OP='UPDATE' AND NEW.account_id<>OLD.account_id AND NOT EXISTS(
   SELECT FROM ownership_transfers t JOIN pilot_logins l ON (l.workspace_id,l.account_id)=(t.workspace_id,t.nominee)
   WHERE t.workspace_id=OLD.workspace_id AND t.proposed_by=OLD.account_id AND t.nominee=NEW.account_id AND t.expires_at>now() AND l.password_hash IS NOT NULL
 ) THEN RAISE EXCEPTION 'An accepted ownership transfer is required' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_practice_owner BEFORE INSERT OR UPDATE OR DELETE ON practice_owners FOR EACH ROW EXECUTE FUNCTION medbook_guard_owner();
CREATE FUNCTION medbook_keep_owner_active() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF (NEW.disabled_at IS NOT NULL OR NEW.role<>'admin') AND EXISTS(SELECT FROM practice_owners WHERE workspace_id=NEW.workspace_id AND account_id=NEW.id) THEN
    RAISE EXCEPTION 'Transfer practice ownership first' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER keep_owner_active BEFORE UPDATE OF disabled_at,role ON accounts FOR EACH ROW EXECUTE FUNCTION medbook_keep_owner_active();

CREATE TABLE practice_audit (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,workspace_id uuid NOT NULL,actor_id text NOT NULL,
 event text NOT NULL, target text, clinic_id text, reason text NOT NULL, outcome text NOT NULL DEFAULT 'completed',
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(workspace_id,actor_id) REFERENCES accounts, FOREIGN KEY(workspace_id,clinic_id) REFERENCES clinics
);
CREATE FUNCTION medbook_keep_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 RAISE EXCEPTION 'Practice audit records are append-only' USING ERRCODE='42501';
END $$;
CREATE TRIGGER keep_practice_audit BEFORE UPDATE OR DELETE ON practice_audit FOR EACH ROW EXECUTE FUNCTION medbook_keep_audit();
CREATE INDEX practice_audit_date ON practice_audit(workspace_id,recorded_at DESC);
ALTER TABLE clinics ADD COLUMN revision integer NOT NULL DEFAULT 1;
ALTER TABLE visit_types DROP CONSTRAINT visit_types_minutes_check;
ALTER TABLE visit_types ADD CHECK (minutes BETWEEN 15 AND 180 AND minutes % 15=0);
ALTER TABLE doctor_calendars ADD COLUMN buffer_minutes integer NOT NULL DEFAULT 0 CHECK (buffer_minutes BETWEEN 0 AND 120 AND buffer_minutes%15=0);
ALTER TABLE doctor_calendars ADD COLUMN lead_minutes integer NOT NULL DEFAULT 0 CHECK (lead_minutes BETWEEN 0 AND 10080);
ALTER TABLE doctor_calendars ADD COLUMN horizon_days integer NOT NULL DEFAULT 28 CHECK (horizon_days BETWEEN 1 AND 120);
CREATE TABLE exceptional_hours (
 workspace_id uuid NOT NULL,doctor_id text NOT NULL,day date NOT NULL,start_minute integer NOT NULL,end_minute integer NOT NULL,
 PRIMARY KEY(workspace_id,doctor_id,day,start_minute), FOREIGN KEY(workspace_id,doctor_id) REFERENCES doctor_calendars,
 CHECK (start_minute>=0 AND end_minute<=1440 AND start_minute<end_minute AND start_minute%15=0 AND end_minute%15=0)
);
ALTER TABLE schedule_slots DROP CONSTRAINT schedule_slots_starts_at_check;
ALTER TABLE schedule_slots ADD CHECK (extract(minute from starts_at AT TIME ZONE 'UTC') IN (0,15,30,45) AND extract(second from starts_at AT TIME ZONE 'UTC')=0);
ALTER TABLE appointment_agreements ADD COLUMN inherited boolean NOT NULL DEFAULT false;
-- Freeze the inherited display and cancellation rules of visits predating the original agreement trigger.
INSERT INTO appointment_agreements(workspace_id,reference,clinic_id,clinic_name,city,doctor_name,service_name,minutes,move_notice_minutes,cancel_notice_minutes,inherited)
SELECT a.workspace_id,a.reference,d.clinic_id,c.name,c.city,ac.name,v.name,v.minutes,p.move_notice_minutes,0,true
FROM appointments a JOIN schedule_slots s ON s.id=a.slot_id JOIN doctors d ON (d.workspace_id,d.id)=(s.workspace_id,s.doctor_id)
JOIN accounts ac ON (ac.workspace_id,ac.id)=(d.workspace_id,d.id) JOIN clinics c ON (c.workspace_id,c.id)=(d.workspace_id,d.clinic_id)
JOIN visit_types v ON (v.workspace_id,v.id)=(s.workspace_id,s.visit_type_id)
LEFT JOIN clinic_change_policies p ON (p.workspace_id,p.clinic_id)=(c.workspace_id,c.id) ON CONFLICT DO NOTHING;

CREATE TABLE practitioner_reservations (
 workspace_id uuid NOT NULL,reference text NOT NULL,practitioner_id text NOT NULL,occupied tstzrange NOT NULL,
 minutes integer NOT NULL,buffer_minutes integer NOT NULL,hold_until timestamptz,
 PRIMARY KEY(workspace_id,reference),FOREIGN KEY(workspace_id,reference) REFERENCES appointments,
 FOREIGN KEY(workspace_id,practitioner_id) REFERENCES accounts,
 EXCLUDE USING gist (workspace_id WITH =,practitioner_id WITH =,occupied WITH &&)
);
INSERT INTO practitioner_reservations
 SELECT a.workspace_id,a.reference,d.practitioner_id,tstzrange(s.starts_at,s.starts_at+make_interval(mins=>g.minutes),'[)'),g.minutes,0,
 CASE WHEN a.status='awaiting_payment' THEN a.hold_until END
 FROM appointments a JOIN schedule_slots s ON s.id=a.slot_id JOIN doctors d ON (d.workspace_id,d.id)=(s.workspace_id,s.doctor_id)
 JOIN appointment_agreements g ON (g.workspace_id,g.reference)=(a.workspace_id,a.reference)
 WHERE a.status IN ('confirmed','checked_in','completed','no_show') OR (a.status='awaiting_payment' AND a.hold_until>now());
CREATE FUNCTION medbook_occupy_practitioner() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE sl record; duration integer; buffer integer;
BEGIN
 IF NEW.status IN ('cancelled','expired') OR (NEW.status='awaiting_payment' AND NEW.hold_until<=now()) THEN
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
   tstzrange(sl.starts_at,sl.starts_at+make_interval(mins=>duration+buffer),'[)'),duration,buffer,CASE WHEN NEW.status='awaiting_payment' THEN NEW.hold_until END)
 ON CONFLICT(workspace_id,reference) DO UPDATE SET occupied=excluded.occupied,hold_until=excluded.hold_until;
 RETURN NEW;
END $$;
CREATE TRIGGER occupy_practitioner AFTER INSERT OR UPDATE OF slot_id,status,hold_until ON appointments FOR EACH ROW EXECUTE FUNCTION medbook_occupy_practitioner();

-- Every discovery or checkout channel uses this projection. No patient details are projected.
CREATE VIEW practice_slot_options AS
 SELECT s.id,s.workspace_id,s.doctor_id,s.visit_type_id,s.starts_at,d.practitioner_id,
 (s.published AND NOT s.blocked AND a.disabled_at IS NULL AND s.starts_at>now()+make_interval(mins=>COALESCE(c.lead_minutes,0))
 AND (s.starts_at AT TIME ZONE 'Africa/Harare')::date <= (now() AT TIME ZONE 'Africa/Harare')::date+COALESCE(c.horizon_days,28)) AS offered,
 NOT EXISTS(SELECT FROM practitioner_reservations r WHERE r.workspace_id=s.workspace_id AND r.practitioner_id=d.practitioner_id
 AND (r.hold_until IS NULL OR r.hold_until>now())
 AND r.occupied && tstzrange(s.starts_at,s.starts_at+make_interval(mins=>v.minutes+COALESCE(c.buffer_minutes,0)),'[)')) AS free
 FROM schedule_slots s JOIN doctors d ON (d.workspace_id,d.id)=(s.workspace_id,s.doctor_id)
 JOIN accounts a ON (a.workspace_id,a.id)=(d.workspace_id,d.practitioner_id)
 JOIN visit_types v ON (v.workspace_id,v.id)=(s.workspace_id,s.visit_type_id)
 LEFT JOIN doctor_calendars c ON (c.workspace_id,c.doctor_id)=(s.workspace_id,s.doctor_id);

CREATE OR REPLACE FUNCTION medbook_publish_calendar(ws uuid,clinician text,rebuild boolean DEFAULT false) RETURNS void LANGUAGE plpgsql AS $$
DECLARE today date:=(now() AT TIME ZONE 'Africa/Harare')::date; horizon date; first_day date; service text; duration integer; buffer integer;
BEGIN
 SELECT today+c.horizon_days,CASE WHEN rebuild THEN today ELSE greatest(today,c.published_through+1) END,p.visit_type_id,v.minutes,c.buffer_minutes
 INTO horizon,first_day,service,duration,buffer FROM doctor_calendars c JOIN doctor_profiles p USING(workspace_id,doctor_id)
 JOIN visit_types v ON (v.workspace_id,v.id)=(p.workspace_id,p.visit_type_id) WHERE c.workspace_id=ws AND c.doctor_id=clinician
 AND (rebuild OR c.published_through IS NULL OR c.published_through<today+c.horizon_days) FOR UPDATE OF c;
 IF NOT FOUND THEN RETURN; END IF;
 WITH days AS (SELECT first_day+i AS day FROM generate_series(0,horizon-first_day) i),
 periods AS (
 SELECT d.day,h.start_minute,h.end_minute FROM days d JOIN weekly_hours h ON h.workspace_id=ws AND h.doctor_id=clinician AND h.weekday=extract(isodow FROM d.day)
 WHERE NOT EXISTS(SELECT FROM exceptional_hours x WHERE x.workspace_id=ws AND x.doctor_id=clinician AND x.day=d.day)
 UNION ALL SELECT x.day,x.start_minute,x.end_minute FROM exceptional_hours x JOIN days d ON d.day=x.day WHERE x.workspace_id=ws AND x.doctor_id=clinician
 ), desired AS MATERIALIZED(
 SELECT (p.day::timestamp+make_interval(mins=>m)) AT TIME ZONE 'Africa/Harare' AS starts_at FROM periods p
 CROSS JOIN LATERAL generate_series(p.start_minute::int,p.end_minute::int-duration,duration+buffer) m
 WHERE NOT EXISTS(SELECT FROM doctor_days_off x WHERE x.workspace_id=ws AND x.doctor_id=clinician AND x.day=p.day)
 ), withdrawn AS (
 UPDATE schedule_slots s SET published=false WHERE rebuild AND s.workspace_id=ws AND s.doctor_id=clinician AND s.published AND s.starts_at>now()
 AND NOT EXISTS(SELECT FROM desired x WHERE x.starts_at=s.starts_at))
 INSERT INTO schedule_slots(workspace_id,doctor_id,visit_type_id,starts_at) SELECT ws,clinician,service,starts_at FROM desired WHERE starts_at>now() ORDER BY starts_at
 ON CONFLICT(workspace_id,doctor_id,starts_at) DO UPDATE SET published=true WHERE NOT schedule_slots.published;
 UPDATE doctor_calendars SET published_through=horizon WHERE workspace_id=ws AND doctor_id=clinician;
END $$;
CREATE OR REPLACE FUNCTION medbook_roll_calendars(ws uuid DEFAULT NULL,clinician text DEFAULT NULL) RETURNS void LANGUAGE plpgsql AS $$
DECLARE c record;
BEGIN
 FOR c IN SELECT a.workspace_id,a.doctor_id FROM doctor_calendars a JOIN workspaces w ON w.id=a.workspace_id
 WHERE (a.published_through IS NULL OR a.published_through<(now() AT TIME ZONE 'Africa/Harare')::date+a.horizon_days)
 AND (ws=a.workspace_id OR (ws IS NULL AND NOT w.demo)) AND (clinician IS NULL OR clinician=a.doctor_id)
 ORDER BY a.workspace_id,a.doctor_id LOOP PERFORM medbook_publish_calendar(c.workspace_id,c.doctor_id); END LOOP;
END $$;

CREATE OR REPLACE VIEW patient_visit_rules AS SELECT a.workspace_id,a.reference,a.patient_id,s.doctor_id,s.visit_type_id,
 COALESCE(g.city,c.city) AS city,g.reference IS NOT NULL AND NOT g.inherited AS terms_recorded,
 CASE WHEN g.reference IS NULL THEN policy.move_notice_minutes ELSE g.move_notice_minutes END AS move_notice_minutes,
 COALESCE(g.cancel_notice_minutes,0) AS cancel_notice_minutes
 FROM appointments a JOIN schedule_slots s ON (s.workspace_id,s.id)=(a.workspace_id,a.slot_id)
 JOIN doctors d ON (d.workspace_id,d.id)=(s.workspace_id,s.doctor_id)
 JOIN clinics c ON (c.workspace_id,c.id)=(d.workspace_id,d.clinic_id)
 LEFT JOIN appointment_agreements g ON (g.workspace_id,g.reference)=(a.workspace_id,a.reference)
 LEFT JOIN clinic_change_policies policy ON (policy.workspace_id,policy.clinic_id)=(c.workspace_id,c.id);
