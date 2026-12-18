ALTER TABLE medbook_v2.practitioner_workspaces
  ADD COLUMN confirmation_mode text NOT NULL DEFAULT 'review'
    CHECK (confirmation_mode IN ('review','instant')),
  ADD COLUMN review_window_hours smallint NOT NULL DEFAULT 24
    CHECK (review_window_hours BETWEEN 1 AND 168);
ALTER TABLE medbook_v2.appointments
  ADD COLUMN request_expires_at timestamptz,
  ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
CREATE UNIQUE INDEX appointments_operation_key ON medbook_v2.appointments(idempotency_key);
CREATE INDEX appointments_pending_expiry ON medbook_v2.appointments(request_expires_at)
  WHERE status='pending';

CREATE TABLE medbook_v2.guest_booking_challenges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  appointment_id uuid NOT NULL REFERENCES medbook_v2.appointments(id),
  token_hash bytea NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE medbook_v2.guest_booking_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  appointment_id uuid NOT NULL REFERENCES medbook_v2.appointments(id),
  token_hash bytea NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE medbook_v2.booking_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  appointment_id uuid NOT NULL REFERENCES medbook_v2.appointments(id),
  recipient_user_id uuid REFERENCES medbook_v2.users(id),
  guest_contact_id uuid REFERENCES medbook_v2.guest_contacts(id),
  kind text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz,
  CHECK ((recipient_user_id IS NULL) <> (guest_contact_id IS NULL))
);
ALTER TABLE medbook_v2.guest_booking_challenges ENABLE ROW LEVEL SECURITY;
ALTER TABLE medbook_v2.guest_booking_challenges FORCE ROW LEVEL SECURITY;
ALTER TABLE medbook_v2.guest_booking_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE medbook_v2.guest_booking_sessions FORCE ROW LEVEL SECURITY;
ALTER TABLE medbook_v2.booking_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE medbook_v2.booking_notifications FORCE ROW LEVEL SECURITY;

GRANT SELECT,INSERT,UPDATE ON medbook_v2.guest_contacts,medbook_v2.appointments,
  medbook_v2.guest_booking_challenges,medbook_v2.guest_booking_sessions,
  medbook_v2.booking_notifications TO medbook_v2_auth;
GRANT SELECT,INSERT ON medbook_v2.appointment_events TO medbook_v2_auth;
GRANT USAGE,SELECT ON SEQUENCE medbook_v2.appointment_events_id_seq TO medbook_v2_auth;
GRANT SELECT ON medbook_v2.availability_exceptions TO medbook_v2_auth;
GRANT UPDATE(confirmation_mode,review_window_hours) ON medbook_v2.practitioner_workspaces TO medbook_v2_web;
GRANT SELECT(confirmation_mode,review_window_hours) ON medbook_v2.practitioner_workspaces TO medbook_v2_web;

CREATE POLICY auth_guests ON medbook_v2.guest_contacts TO medbook_v2_auth USING (true) WITH CHECK (true);
CREATE POLICY auth_appointments ON medbook_v2.appointments TO medbook_v2_auth USING (true) WITH CHECK (true);
CREATE POLICY auth_appointment_events ON medbook_v2.appointment_events TO medbook_v2_auth USING (true) WITH CHECK (true);
CREATE POLICY auth_booking_challenges ON medbook_v2.guest_booking_challenges TO medbook_v2_auth USING (true) WITH CHECK (true);
CREATE POLICY auth_booking_sessions ON medbook_v2.guest_booking_sessions TO medbook_v2_auth USING (true) WITH CHECK (true);
CREATE POLICY auth_booking_notifications ON medbook_v2.booking_notifications TO medbook_v2_auth USING (true) WITH CHECK (true);
CREATE POLICY auth_booking_exceptions ON medbook_v2.availability_exceptions FOR SELECT TO medbook_v2_auth USING (true);
