ALTER TABLE medbook_v2.sessions ADD COLUMN admin_verified_at timestamptz;
CREATE TABLE medbook_v2.admin_factors (
  user_id uuid PRIMARY KEY REFERENCES medbook_v2.users(id),
  secret_encrypted text NOT NULL,
  last_totp_step bigint NOT NULL DEFAULT -1
);
ALTER TABLE medbook_v2.admin_factors ENABLE ROW LEVEL SECURITY;
ALTER TABLE medbook_v2.admin_factors FORCE ROW LEVEL SECURITY;
ALTER TABLE medbook_v2.verification_applications
  ADD COLUMN decision_note text,
  ADD COLUMN reviewed_by uuid REFERENCES medbook_v2.users(id);
ALTER TABLE medbook_v2.credential_evidence
  ADD COLUMN filename text,
  ADD COLUMN mime_type text,
  ADD COLUMN size_bytes integer,
  ALTER COLUMN scan_status SET DEFAULT 'quarantined';
CREATE TABLE medbook_v2.verification_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  application_id uuid NOT NULL REFERENCES medbook_v2.verification_applications(id),
  actor_user_id uuid NOT NULL REFERENCES medbook_v2.users(id),
  from_status text,
  to_status text NOT NULL,
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE medbook_v2.verification_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE medbook_v2.verification_events FORCE ROW LEVEL SECURITY;
ALTER TABLE medbook_v2.practitioner_workspaces
  ADD COLUMN booking_notice_hours smallint NOT NULL DEFAULT 24 CHECK (booking_notice_hours BETWEEN 0 AND 720),
  ADD COLUMN cancellation_notice_hours smallint NOT NULL DEFAULT 24 CHECK (cancellation_notice_hours BETWEEN 0 AND 720),
  ADD COLUMN accepts_new_patients boolean NOT NULL DEFAULT true;

GRANT SELECT,UPDATE ON medbook_v2.admin_factors TO medbook_v2_auth;
GRANT SELECT,UPDATE(admin_verified_at) ON medbook_v2.sessions TO medbook_v2_auth;
GRANT SELECT ON medbook_v2.platform_grants TO medbook_v2_auth;
CREATE POLICY auth_admin_factors ON medbook_v2.admin_factors TO medbook_v2_auth USING (true) WITH CHECK (true);
CREATE POLICY auth_platform_grants ON medbook_v2.platform_grants FOR SELECT TO medbook_v2_auth USING (true);

GRANT SELECT,INSERT,UPDATE ON medbook_v2.verification_applications TO medbook_v2_auth;
GRANT SELECT,INSERT ON medbook_v2.verification_events TO medbook_v2_auth;
GRANT SELECT,INSERT ON medbook_v2.credential_evidence TO medbook_v2_auth;
GRANT INSERT ON medbook_v2.audit_events TO medbook_v2_auth;
GRANT SELECT ON medbook_v2.professions,medbook_v2.specialties,medbook_v2.services,
  medbook_v2.availability_rules,medbook_v2.subscriptions TO medbook_v2_auth;
GRANT UPDATE(public_name,title,biography,booking_notice_hours,cancellation_notice_hours,accepts_new_patients)
  ON medbook_v2.practitioner_workspaces TO medbook_v2_auth;
CREATE POLICY auth_applications ON medbook_v2.verification_applications TO medbook_v2_auth USING (true) WITH CHECK (true);
CREATE POLICY auth_events ON medbook_v2.verification_events TO medbook_v2_auth USING (true) WITH CHECK (true);
CREATE POLICY auth_evidence ON medbook_v2.credential_evidence TO medbook_v2_auth USING (true) WITH CHECK (true);
CREATE POLICY auth_audit ON medbook_v2.audit_events FOR INSERT TO medbook_v2_auth WITH CHECK (true);
CREATE POLICY auth_professions ON medbook_v2.professions FOR SELECT TO medbook_v2_auth USING (true);
CREATE POLICY auth_specialties ON medbook_v2.specialties FOR SELECT TO medbook_v2_auth USING (true);
CREATE POLICY auth_services ON medbook_v2.services FOR SELECT TO medbook_v2_auth USING (true);
CREATE POLICY auth_availability ON medbook_v2.availability_rules FOR SELECT TO medbook_v2_auth USING (true);
CREATE POLICY auth_subscriptions ON medbook_v2.subscriptions FOR SELECT TO medbook_v2_auth USING (true);

GRANT UPDATE(booking_notice_hours,cancellation_notice_hours,accepts_new_patients)
  ON medbook_v2.practitioner_workspaces TO medbook_v2_web;
GRANT SELECT,INSERT,UPDATE ON medbook_v2.verification_applications TO medbook_v2_web;
GRANT SELECT(id,application_id,sha256,scan_status,filename,mime_type,size_bytes,uploaded_at)
  ON medbook_v2.credential_evidence TO medbook_v2_web;
GRANT SELECT ON medbook_v2.verification_events TO medbook_v2_web;
CREATE POLICY own_applications ON medbook_v2.verification_applications FOR SELECT TO medbook_v2_web USING (
  EXISTS (SELECT 1 FROM medbook_v2.practitioner_workspaces p
    WHERE p.id=practitioner_id AND p.owner_user_id=medbook_v2.actor_id()));
CREATE POLICY own_evidence ON medbook_v2.credential_evidence FOR SELECT TO medbook_v2_web USING (
  EXISTS (SELECT 1 FROM medbook_v2.verification_applications a
    JOIN medbook_v2.practitioner_workspaces p ON p.id=a.practitioner_id
    WHERE a.id=application_id AND p.owner_user_id=medbook_v2.actor_id()));
CREATE POLICY own_events ON medbook_v2.verification_events FOR SELECT TO medbook_v2_web USING (
  EXISTS (SELECT 1 FROM medbook_v2.verification_applications a
    JOIN medbook_v2.practitioner_workspaces p ON p.id=a.practitioner_id
    WHERE a.id=application_id AND p.owner_user_id=medbook_v2.actor_id()));
