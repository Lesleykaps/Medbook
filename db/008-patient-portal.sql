-- A missing clinic policy keeps the original cancellation window and staff-managed moves.
CREATE TABLE clinic_change_policies (
 workspace_id uuid NOT NULL, clinic_id text NOT NULL,
 move_notice_minutes integer CHECK (move_notice_minutes BETWEEN 0 AND 10080),
 cancel_notice_minutes integer NOT NULL CHECK (cancel_notice_minutes BETWEEN 0 AND 10080),
 PRIMARY KEY(workspace_id,clinic_id), FOREIGN KEY(workspace_id,clinic_id) REFERENCES clinics
);
CREATE TABLE appointment_agreements (
 workspace_id uuid NOT NULL, reference text NOT NULL, clinic_id text NOT NULL,
 clinic_name text NOT NULL, city text NOT NULL, doctor_name text NOT NULL, service_name text NOT NULL,
 minutes integer NOT NULL, move_notice_minutes integer, cancel_notice_minutes integer NOT NULL,
 PRIMARY KEY(workspace_id,reference), FOREIGN KEY(workspace_id,reference) REFERENCES appointments
);
CREATE FUNCTION medbook_record_agreement() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 INSERT INTO appointment_agreements
 SELECT NEW.workspace_id,NEW.reference,c.id,c.name,c.city,ac.name,v.name,v.minutes,policy.move_notice_minutes,COALESCE(policy.cancel_notice_minutes,0)
 FROM schedule_slots s JOIN visit_types v ON (v.workspace_id,v.id)=(s.workspace_id,s.visit_type_id)
 JOIN doctors d ON (d.workspace_id,d.id)=(s.workspace_id,s.doctor_id)
 JOIN accounts ac ON (ac.workspace_id,ac.id)=(d.workspace_id,d.id)
 JOIN clinics c ON (c.workspace_id,c.id)=(d.workspace_id,d.clinic_id)
 LEFT JOIN clinic_change_policies policy ON (policy.workspace_id,policy.clinic_id)=(c.workspace_id,c.id)
 WHERE s.id=NEW.slot_id;
 RETURN NEW;
END $$;
CREATE TRIGGER capture_appointment_terms AFTER INSERT ON appointments FOR EACH ROW EXECUTE FUNCTION medbook_record_agreement();

CREATE VIEW patient_visit_rules AS SELECT a.workspace_id,a.reference,a.patient_id,s.doctor_id,s.visit_type_id,
 COALESCE(g.city,c.city) AS city,g.reference IS NOT NULL AS terms_recorded,
 CASE WHEN g.reference IS NULL THEN policy.move_notice_minutes ELSE g.move_notice_minutes END AS move_notice_minutes,
 COALESCE(g.cancel_notice_minutes,0) AS cancel_notice_minutes
 FROM appointments a JOIN schedule_slots s ON (s.workspace_id,s.id)=(a.workspace_id,a.slot_id)
 JOIN doctors d ON (d.workspace_id,d.id)=(s.workspace_id,s.doctor_id)
 JOIN clinics c ON (c.workspace_id,c.id)=(d.workspace_id,d.clinic_id)
 LEFT JOIN appointment_agreements g ON (g.workspace_id,g.reference)=(a.workspace_id,a.reference)
 LEFT JOIN clinic_change_policies policy ON (policy.workspace_id,policy.clinic_id)=(c.workspace_id,c.id);

CREATE TABLE appointment_operations (
 workspace_id uuid NOT NULL,account_id text NOT NULL,operation_key uuid NOT NULL,
 fingerprint text NOT NULL, reference text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(workspace_id,account_id,operation_key),
 FOREIGN KEY(workspace_id,account_id) REFERENCES accounts,
 FOREIGN KEY(workspace_id,reference) REFERENCES appointments
);
CREATE TABLE appointment_changes (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,workspace_id uuid NOT NULL,reference text NOT NULL,
 actor_id text, event text NOT NULL,previous_time timestamptz,visit_time timestamptz NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(workspace_id,reference) REFERENCES appointments, FOREIGN KEY(workspace_id,actor_id) REFERENCES accounts
);
CREATE INDEX changes_by_visit ON appointment_changes(workspace_id,reference,id);
CREATE FUNCTION medbook_patient_history() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE prior timestamptz; event_name text:=NEW.status;
BEGIN
 IF TG_OP='UPDATE' THEN
   IF (OLD.status,OLD.slot_id)=(NEW.status,NEW.slot_id) THEN RETURN NEW; END IF;
   IF OLD.slot_id<>NEW.slot_id THEN SELECT starts_at INTO prior FROM schedule_slots WHERE id=OLD.slot_id; event_name:='rescheduled'; END IF;
 END IF;
 INSERT INTO appointment_changes(workspace_id,reference,actor_id,event,previous_time,visit_time)
 SELECT NEW.workspace_id,NEW.reference,NULLIF(current_setting('medbook.change_actor',true),''),event_name,prior,s.starts_at FROM schedule_slots s WHERE s.id=NEW.slot_id;
 RETURN NEW;
END $$;
CREATE TRIGGER record_appointment_change AFTER INSERT OR UPDATE OF slot_id,status ON appointments FOR EACH ROW EXECUTE FUNCTION medbook_patient_history();

CREATE TABLE patient_preferences (
 workspace_id uuid NOT NULL,account_id text NOT NULL,phone text,language text NOT NULL DEFAULT 'English',
 email_by_default boolean NOT NULL DEFAULT false,revision integer NOT NULL DEFAULT 1,
 PRIMARY KEY(workspace_id,account_id),FOREIGN KEY(workspace_id,account_id) REFERENCES accounts
);
CREATE TABLE patient_preference_history (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,workspace_id uuid NOT NULL,account_id text NOT NULL,
 email_by_default boolean NOT NULL, changed_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(workspace_id,account_id) REFERENCES accounts
);
CREATE TABLE patient_data_requests (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),workspace_id uuid NOT NULL,account_id text NOT NULL,
 kind text NOT NULL CHECK(kind IN ('access','correction','export','deletion')),
 state text NOT NULL DEFAULT 'received' CHECK(state IN ('received','reviewing','closed')),
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), reviewer_id text,
 FOREIGN KEY(workspace_id,account_id) REFERENCES accounts, FOREIGN KEY(workspace_id,reviewer_id) REFERENCES accounts
);
CREATE UNIQUE INDEX one_open_patient_request ON patient_data_requests(workspace_id,account_id,kind) WHERE state<>'closed';
ALTER TABLE pilot_logins ADD COLUMN email_verified_at timestamptz;
CREATE TABLE patient_identity_links (
 digest text PRIMARY KEY,workspace_id uuid NOT NULL,account_id text NOT NULL,email text NOT NULL,
 purpose text NOT NULL CHECK(purpose IN ('verify','reset')), issued_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 expires_at timestamptz NOT NULL,used_at timestamptz,
 FOREIGN KEY(workspace_id,account_id) REFERENCES pilot_logins
);
CREATE INDEX patient_links_by_owner ON patient_identity_links(workspace_id,account_id,purpose,issued_at DESC);
CREATE TABLE patient_identity_rate (
 bucket text PRIMARY KEY, window_start timestamptz NOT NULL, attempts integer NOT NULL
);
