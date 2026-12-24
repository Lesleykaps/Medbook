CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE SCHEMA IF NOT EXISTS medbook_v2;
REVOKE ALL ON SCHEMA medbook_v2 FROM PUBLIC;

CREATE TABLE medbook_v2.users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE CHECK (email = lower(email) AND length(email) <= 320),
  name text NOT NULL CHECK (length(trim(name)) BETWEEN 2 AND 160),
  phone text,
  password_hash text NOT NULL,
  terms_accepted_at timestamptz,
  email_verified_at timestamptz,
  suspended_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE medbook_v2.patient_profiles (
  user_id uuid PRIMARY KEY REFERENCES medbook_v2.users(id),
  phone text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE medbook_v2.guest_contacts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL CHECK (email = lower(email)),
  name text NOT NULL,
  phone text,
  email_verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE medbook_v2.professions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  active boolean NOT NULL DEFAULT true
);
CREATE TABLE medbook_v2.practitioner_workspaces (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL UNIQUE REFERENCES medbook_v2.users(id),
  slug text NOT NULL UNIQUE,
  profession_id uuid REFERENCES medbook_v2.professions(id),
  title text,
  biography text,
  public_name text,
  publication_enabled boolean NOT NULL DEFAULT false,
  suspended_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE medbook_v2.specialties (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profession_id uuid NOT NULL REFERENCES medbook_v2.professions(id),
  slug text NOT NULL,
  name text NOT NULL,
  UNIQUE (profession_id, slug)
);
CREATE TABLE medbook_v2.practitioner_specialties (
  practitioner_id uuid NOT NULL REFERENCES medbook_v2.practitioner_workspaces(id),
  specialty_id uuid NOT NULL REFERENCES medbook_v2.specialties(id),
  PRIMARY KEY (practitioner_id, specialty_id)
);
CREATE TABLE medbook_v2.locations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  practitioner_id uuid NOT NULL REFERENCES medbook_v2.practitioner_workspaces(id),
  label text NOT NULL,
  city text NOT NULL,
  address text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  UNIQUE (id, practitioner_id)
);
CREATE TABLE medbook_v2.services (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  practitioner_id uuid NOT NULL REFERENCES medbook_v2.practitioner_workspaces(id),
  name text NOT NULL,
  description text,
  duration_minutes integer NOT NULL CHECK (duration_minutes BETWEEN 5 AND 480),
  fee_minor integer NOT NULL CHECK (fee_minor >= 0),
  currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  active boolean NOT NULL DEFAULT false,
  UNIQUE (id, practitioner_id)
);
CREATE TABLE medbook_v2.availability_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  practitioner_id uuid NOT NULL REFERENCES medbook_v2.practitioner_workspaces(id),
  weekday smallint NOT NULL CHECK (weekday BETWEEN 1 AND 7),
  starts_local time NOT NULL,
  ends_local time NOT NULL,
  timezone text NOT NULL DEFAULT 'Africa/Harare',
  CHECK (starts_local < ends_local)
);
CREATE TABLE medbook_v2.availability_exceptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  practitioner_id uuid NOT NULL REFERENCES medbook_v2.practitioner_workspaces(id),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  kind text NOT NULL CHECK (kind IN ('open', 'closed')),
  CHECK (starts_at < ends_at)
);
CREATE TABLE medbook_v2.verification_applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  practitioner_id uuid NOT NULL REFERENCES medbook_v2.practitioner_workspaces(id),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  status text NOT NULL CHECK (status IN ('draft','submitted','under_review','changes_requested','approved','rejected')),
  submitted_at timestamptz,
  decided_at timestamptz,
  UNIQUE (practitioner_id, version)
);
CREATE TABLE medbook_v2.credential_evidence (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL REFERENCES medbook_v2.verification_applications(id),
  private_storage_key text NOT NULL,
  sha256 text NOT NULL,
  scan_status text NOT NULL CHECK (scan_status IN ('quarantined','clean','rejected')),
  uploaded_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE medbook_v2.subscriptions (
  practitioner_id uuid PRIMARY KEY REFERENCES medbook_v2.practitioner_workspaces(id),
  status text NOT NULL CHECK (status IN ('trial_not_started','trial_active','active','payment_pending','past_due','expired','cancelled')),
  trial_started_at timestamptz,
  trial_ends_at timestamptz,
  period_ends_at timestamptz,
  CHECK ((trial_started_at IS NULL AND trial_ends_at IS NULL) OR (trial_started_at IS NOT NULL AND trial_ends_at = trial_started_at + interval '14 days'))
);
CREATE TABLE medbook_v2.appointments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference text NOT NULL UNIQUE,
  practitioner_id uuid NOT NULL REFERENCES medbook_v2.practitioner_workspaces(id),
  service_id uuid NOT NULL,
  patient_user_id uuid REFERENCES medbook_v2.patient_profiles(user_id),
  guest_contact_id uuid REFERENCES medbook_v2.guest_contacts(id),
  location_id uuid,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  status text NOT NULL CHECK (status IN ('pending','confirmed','declined','cancelled','completed','no_show','expired')),
  fee_minor integer NOT NULL CHECK (fee_minor >= 0),
  currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  service_name text NOT NULL,
  policy_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  idempotency_key uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (service_id, practitioner_id) REFERENCES medbook_v2.services(id, practitioner_id),
  FOREIGN KEY (location_id, practitioner_id) REFERENCES medbook_v2.locations(id, practitioner_id),
  CHECK ((patient_user_id IS NULL) <> (guest_contact_id IS NULL)),
  CHECK (starts_at < ends_at),
  UNIQUE (patient_user_id, idempotency_key),
  UNIQUE (guest_contact_id, idempotency_key),
  EXCLUDE USING gist (practitioner_id WITH =, tstzrange(starts_at, ends_at, '[)') WITH &&)
    WHERE (status IN ('pending','confirmed'))
);
CREATE INDEX appointments_patient_time ON medbook_v2.appointments(patient_user_id, starts_at DESC);
CREATE INDEX appointments_practitioner_time ON medbook_v2.appointments(practitioner_id, starts_at DESC);
CREATE TABLE medbook_v2.appointment_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  appointment_id uuid NOT NULL REFERENCES medbook_v2.appointments(id),
  actor_user_id uuid REFERENCES medbook_v2.users(id),
  kind text NOT NULL,
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE medbook_v2.platform_grants (
  user_id uuid NOT NULL REFERENCES medbook_v2.users(id),
  permission text NOT NULL CHECK (permission IN ('verification','finance','support','security','operations')),
  PRIMARY KEY (user_id, permission)
);
CREATE TABLE medbook_v2.audit_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_user_id uuid REFERENCES medbook_v2.users(id),
  action text NOT NULL,
  subject_type text NOT NULL,
  subject_id uuid,
  occurred_at timestamptz NOT NULL DEFAULT now()
);

-- Until authenticated policies are installed, every private table denies non-owner access.
DO $$ DECLARE item record; BEGIN
  FOR item IN SELECT tablename FROM pg_tables WHERE schemaname = 'medbook_v2' LOOP
    EXECUTE format('ALTER TABLE medbook_v2.%I ENABLE ROW LEVEL SECURITY', item.tablename);
    EXECUTE format('ALTER TABLE medbook_v2.%I FORCE ROW LEVEL SECURITY', item.tablename);
  END LOOP;
END $$;
