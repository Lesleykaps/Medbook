ALTER TABLE accounts DROP CONSTRAINT accounts_role_check;
ALTER TABLE accounts ADD CHECK (role IN ('patient','doctor','admin','receptionist'));

CREATE TABLE reception_assignments (
  workspace_id uuid NOT NULL, account_id text NOT NULL, clinic_id text NOT NULL,
  PRIMARY KEY(workspace_id,account_id),
  FOREIGN KEY(workspace_id,account_id) REFERENCES accounts,
  FOREIGN KEY(workspace_id,clinic_id) REFERENCES clinics
);
CREATE VIEW reception_scope AS
  SELECT r.workspace_id,r.account_id,r.clinic_id FROM reception_assignments r
  JOIN accounts a ON (a.workspace_id,a.id)=(r.workspace_id,r.account_id) WHERE a.role='receptionist';

CREATE TABLE clinic_patients (
  workspace_id uuid NOT NULL, clinic_id text NOT NULL, patient_id text NOT NULL,
  PRIMARY KEY(workspace_id,clinic_id,patient_id),
  FOREIGN KEY(workspace_id,clinic_id) REFERENCES clinics,
  FOREIGN KEY(workspace_id,patient_id) REFERENCES accounts
);
-- A prior booking establishes a patient relationship with that particular clinic.
INSERT INTO clinic_patients SELECT DISTINCT a.workspace_id,d.clinic_id,a.patient_id
FROM appointments a JOIN schedule_slots s ON s.id=a.slot_id
JOIN doctors d ON (d.workspace_id,d.id)=(s.workspace_id,s.doctor_id) ON CONFLICT DO NOTHING;
CREATE FUNCTION medbook_register_clinic_patient() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO clinic_patients SELECT NEW.workspace_id,d.clinic_id,NEW.patient_id
  FROM schedule_slots s JOIN doctors d ON (d.workspace_id,d.id)=(s.workspace_id,s.doctor_id)
  WHERE s.workspace_id=NEW.workspace_id AND s.id=NEW.slot_id ON CONFLICT DO NOTHING;
  RETURN NEW;
END $$;
CREATE TRIGGER register_clinic_patient AFTER INSERT ON appointments FOR EACH ROW EXECUTE FUNCTION medbook_register_clinic_patient();

ALTER TABLE appointment_agreements ADD UNIQUE(workspace_id,reference,clinic_id);
CREATE TABLE clinic_intake_options (
  workspace_id uuid NOT NULL, clinic_id text NOT NULL, whatsapp boolean NOT NULL DEFAULT false,
  PRIMARY KEY(workspace_id,clinic_id), FOREIGN KEY(workspace_id,clinic_id) REFERENCES clinics
);
CREATE TABLE reception_change_reasons (
  workspace_id uuid NOT NULL,reference text NOT NULL,revision integer NOT NULL,
  reason text NOT NULL CHECK(reason IN ('patient_request','clinic_schedule','entry_correction')),
  PRIMARY KEY(workspace_id,reference,revision), FOREIGN KEY(workspace_id,reference) REFERENCES appointments
);
CREATE TABLE assisted_bookings (
  workspace_id uuid NOT NULL, reference text NOT NULL, clinic_id text NOT NULL, entered_by text NOT NULL,
  source text NOT NULL CHECK(source IN ('phone','walk_in','whatsapp')), email_allowed boolean NOT NULL,
  consent_version text NOT NULL, recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(workspace_id,reference), FOREIGN KEY(workspace_id,reference,clinic_id) REFERENCES appointment_agreements(workspace_id,reference,clinic_id),
  FOREIGN KEY(workspace_id,entered_by) REFERENCES accounts
);
CREATE FUNCTION medbook_validate_intake() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM reception_scope r JOIN appointments a ON a.workspace_id=r.workspace_id
    JOIN clinic_patients cp ON (cp.workspace_id,cp.clinic_id,cp.patient_id)=(r.workspace_id,r.clinic_id,a.patient_id)
    WHERE r.workspace_id=NEW.workspace_id AND r.clinic_id=NEW.clinic_id AND r.account_id=NEW.entered_by AND a.reference=NEW.reference
  ) THEN RAISE EXCEPTION 'Invalid clinic intake assignment' USING ERRCODE='42501'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER validate_assisted_booking BEFORE INSERT OR UPDATE ON assisted_bookings FOR EACH ROW EXECUTE FUNCTION medbook_validate_intake();
ALTER TABLE appointments DROP CONSTRAINT appointments_status_check;
ALTER TABLE appointments ADD CHECK(status IN ('confirmed','cancelled','awaiting_payment','expired','checked_in','completed','no_show'));
DROP INDEX active_appointment_per_slot;
CREATE UNIQUE INDEX active_appointment_per_slot ON appointments(slot_id)
  WHERE status IN ('confirmed','awaiting_payment','checked_in','completed','no_show');
CREATE OR REPLACE VIEW reserved_slots AS SELECT workspace_id,slot_id FROM appointments
  WHERE status IN ('confirmed','checked_in','completed','no_show') OR (status='awaiting_payment' AND hold_until>now());

CREATE TABLE clinic_reminder_settings (
  workspace_id uuid NOT NULL,clinic_id text NOT NULL, day_before boolean NOT NULL, two_hours boolean NOT NULL,
  revision integer NOT NULL DEFAULT 1, updated_by text NOT NULL, updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(workspace_id,clinic_id), FOREIGN KEY(workspace_id,clinic_id) REFERENCES clinics,
  FOREIGN KEY(workspace_id,updated_by) REFERENCES accounts
);
ALTER TABLE appointment_notifications ADD COLUMN lead_minutes integer NOT NULL DEFAULT 0;
UPDATE appointment_notifications SET lead_minutes=1440 WHERE kind='reminder';
ALTER TABLE appointment_notifications ADD CHECK (
  (kind='reminder' AND lead_minutes IN (120,1440)) OR (kind<>'reminder' AND lead_minutes=0)
);
DO $$
DECLARE prior_key name;
BEGIN
  SELECT conname INTO STRICT prior_key FROM pg_constraint WHERE conrelid='appointment_notifications'::regclass
    AND contype='u' AND array_length(conkey,1)=5;
  EXECUTE format('ALTER TABLE appointment_notifications DROP CONSTRAINT %I',prior_key);
END $$;
ALTER TABLE appointment_notifications ADD UNIQUE(workspace_id,reference,revision,kind,channel,lead_minutes);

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

ALTER TABLE appointment_notifications ADD UNIQUE(id,workspace_id);
CREATE TABLE notification_followups (
  notice_id uuid PRIMARY KEY, workspace_id uuid NOT NULL,
  FOREIGN KEY(notice_id,workspace_id) REFERENCES appointment_notifications(id,workspace_id),
  handled_by text NOT NULL,handled_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY(workspace_id,handled_by) REFERENCES accounts
);
CREATE INDEX failed_notification_queue ON appointment_notifications(workspace_id,updated_at) WHERE status='failed';
CREATE TABLE notification_escalations (
  notice_id uuid PRIMARY KEY, workspace_id uuid NOT NULL, raised_by text NOT NULL,
  raised_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY(notice_id,workspace_id) REFERENCES appointment_notifications(id,workspace_id),
  FOREIGN KEY(workspace_id,raised_by) REFERENCES accounts
);
