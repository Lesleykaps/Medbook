-- Separate from account sessions: this grant can only view one online booking.
CREATE TABLE guest_booking_access (
  digest text PRIMARY KEY CHECK (digest ~ '^[a-f0-9]{64}$'),
  workspace_id uuid NOT NULL,
  reference text NOT NULL,
  patient_id text NOT NULL,
  contact_digest text NOT NULL CHECK (contact_digest ~ '^[a-f0-9]{64}$'),
  expires_at timestamptz NOT NULL,
  opened boolean NOT NULL DEFAULT false,
  FOREIGN KEY (workspace_id,reference) REFERENCES appointments ON DELETE CASCADE,
  FOREIGN KEY (workspace_id,patient_id) REFERENCES accounts ON DELETE CASCADE
);
CREATE INDEX guest_booking_access_expiry ON guest_booking_access (expires_at);
CREATE INDEX guest_booking_access_appointment ON guest_booking_access (workspace_id,reference);
CREATE INDEX guest_booking_access_patient ON guest_booking_access (workspace_id,patient_id);
ALTER TABLE guest_booking_access ENABLE ROW LEVEL SECURITY;
CREATE POLICY guest_booking_access_service ON guest_booking_access TO medbook_service USING (true) WITH CHECK (true);
REVOKE ALL ON guest_booking_access FROM PUBLIC,medbook_clinic,medbook_worker;
GRANT SELECT,INSERT,UPDATE,DELETE ON guest_booking_access TO medbook_service;
