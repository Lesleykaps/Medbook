CREATE TABLE workspaces (
  id uuid PRIMARY KEY,
  demo boolean NOT NULL DEFAULT false
);
CREATE TABLE accounts (
  workspace_id uuid REFERENCES workspaces,
  id text NOT NULL,
  role text NOT NULL CHECK (role IN ('patient','doctor','admin')),
  name text NOT NULL,
  PRIMARY KEY (workspace_id,id)
);
CREATE TABLE sessions (
  token_hash text PRIMARY KEY,
  workspace_id uuid NOT NULL,
  account_id text NOT NULL,
  expires_at timestamptz NOT NULL,
  FOREIGN KEY (workspace_id,account_id) REFERENCES accounts
);
CREATE TABLE clinics (
  workspace_id uuid REFERENCES workspaces,
  id text NOT NULL,
  name text NOT NULL,
  city text NOT NULL,
  PRIMARY KEY (workspace_id,id)
);
CREATE TABLE doctors (
  workspace_id uuid NOT NULL,
  id text NOT NULL,
  clinic_id text NOT NULL,
  speciality text NOT NULL,
  PRIMARY KEY (workspace_id,id),
  FOREIGN KEY (workspace_id,id) REFERENCES accounts,
  FOREIGN KEY (workspace_id,clinic_id) REFERENCES clinics
);
CREATE TABLE visit_types (
  workspace_id uuid NOT NULL,
  id text NOT NULL,
  doctor_id text NOT NULL,
  name text NOT NULL,
  minutes integer NOT NULL CHECK (minutes = 30),
  fee_cents integer NOT NULL CHECK (fee_cents >= 0),
  currency text NOT NULL CHECK (currency = 'USD'),
  PRIMARY KEY (workspace_id,id),
  UNIQUE (workspace_id,id,doctor_id),
  FOREIGN KEY (workspace_id,doctor_id) REFERENCES doctors
);
-- A published slot is one 30-minute working interval, in the clinic's timezone.
CREATE TABLE schedule_slots (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  workspace_id uuid NOT NULL,
  doctor_id text NOT NULL,
  visit_type_id text NOT NULL,
  starts_at timestamptz NOT NULL,
  blocked boolean NOT NULL DEFAULT false,
  CHECK (extract(minute from starts_at AT TIME ZONE 'UTC') IN (0,30)
         AND extract(second from starts_at AT TIME ZONE 'UTC') = 0),
  UNIQUE (workspace_id,id),
  UNIQUE (workspace_id,doctor_id,starts_at),
  FOREIGN KEY (workspace_id,visit_type_id,doctor_id) REFERENCES visit_types(workspace_id,id,doctor_id)
);
CREATE TABLE appointments (
  workspace_id uuid NOT NULL,
  reference text NOT NULL,
  slot_id bigint NOT NULL,
  patient_id text NOT NULL,
  status text NOT NULL CHECK (status IN ('confirmed','cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id,reference),
  FOREIGN KEY (workspace_id,slot_id) REFERENCES schedule_slots(workspace_id,id),
  FOREIGN KEY (workspace_id,patient_id) REFERENCES accounts
);
CREATE UNIQUE INDEX active_appointment_per_slot ON appointments(slot_id) WHERE status = 'confirmed';
CREATE TABLE payments (
  workspace_id uuid NOT NULL,
  reference text NOT NULL,
  amount_cents integer NOT NULL CHECK (amount_cents >= 0),
  currency text NOT NULL CHECK (currency = 'USD'),
  method text NOT NULL CHECK (method = 'clinic'),
  status text NOT NULL CHECK (status IN ('due','void')),
  PRIMARY KEY (workspace_id,reference),
  FOREIGN KEY (workspace_id,reference) REFERENCES appointments
);
CREATE VIEW appointment_detail AS
  SELECT a.workspace_id, a.reference, a.status, a.patient_id, pat.name AS patient,
         s.id AS slot_id, s.starts_at, d.id AS doctor_id, doc.name AS doctor,
         c.name AS clinic, v.name AS visit, v.minutes, p.amount_cents, p.currency,
         p.status AS payment, a.created_at
  FROM appointments a
  JOIN schedule_slots s ON (s.workspace_id,s.id) = (a.workspace_id,a.slot_id)
  JOIN doctors d ON (d.workspace_id,d.id) = (s.workspace_id,s.doctor_id)
  JOIN accounts doc ON (doc.workspace_id,doc.id) = (d.workspace_id,d.id)
  JOIN accounts pat ON (pat.workspace_id,pat.id) = (a.workspace_id,a.patient_id)
  JOIN clinics c ON (c.workspace_id,c.id) = (d.workspace_id,d.clinic_id)
  JOIN visit_types v ON (v.workspace_id,v.id) = (s.workspace_id,s.visit_type_id)
  JOIN payments p ON (p.workspace_id,p.reference) = (a.workspace_id,a.reference);
