CREATE EXTENSION IF NOT EXISTS pgcrypto;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medbook_v2_auth') THEN CREATE ROLE medbook_v2_auth NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medbook_v2_web') THEN CREATE ROLE medbook_v2_web NOLOGIN; END IF;
END $$;

CREATE TABLE medbook_v2.sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES medbook_v2.users(id),
  token_hash bytea NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  CHECK (expires_at > created_at)
);
CREATE INDEX sessions_user_active ON medbook_v2.sessions(user_id, expires_at) WHERE revoked_at IS NULL;
CREATE TABLE medbook_v2.email_challenges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES medbook_v2.users(id),
  purpose text NOT NULL CHECK (purpose IN ('verify_email','reset_password')),
  token_hash bytea NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  CHECK (expires_at > created_at)
);
CREATE INDEX email_challenges_user ON medbook_v2.email_challenges(user_id, purpose, expires_at);
CREATE TABLE medbook_v2.auth_attempts (
  key_hash bytea PRIMARY KEY,
  attempts integer NOT NULL DEFAULT 0,
  window_start timestamptz NOT NULL DEFAULT now(),
  CHECK (attempts >= 0)
);
ALTER TABLE medbook_v2.sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE medbook_v2.sessions FORCE ROW LEVEL SECURITY;
ALTER TABLE medbook_v2.email_challenges ENABLE ROW LEVEL SECURITY;
ALTER TABLE medbook_v2.email_challenges FORCE ROW LEVEL SECURITY;
ALTER TABLE medbook_v2.auth_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE medbook_v2.auth_attempts FORCE ROW LEVEL SECURITY;

CREATE FUNCTION medbook_v2.actor_id() RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, medbook_v2 AS $$
  SELECT s.user_id FROM medbook_v2.sessions s JOIN medbook_v2.users u ON u.id=s.user_id
  WHERE s.token_hash=public.digest(current_setting('medbook.session_token', true), 'sha256')
    AND s.expires_at > now() AND s.revoked_at IS NULL AND u.suspended_at IS NULL
  LIMIT 1
$$;
REVOKE ALL ON FUNCTION medbook_v2.actor_id() FROM PUBLIC;
GRANT USAGE ON SCHEMA medbook_v2 TO medbook_v2_auth,medbook_v2_web;
GRANT EXECUTE ON FUNCTION medbook_v2.actor_id() TO medbook_v2_web;

GRANT SELECT,INSERT,UPDATE ON medbook_v2.users,medbook_v2.patient_profiles,medbook_v2.practitioner_workspaces,
  medbook_v2.sessions,medbook_v2.email_challenges TO medbook_v2_auth;
GRANT SELECT,INSERT,UPDATE ON medbook_v2.auth_attempts TO medbook_v2_auth;
CREATE POLICY auth_users ON medbook_v2.users TO medbook_v2_auth USING (true) WITH CHECK (true);
CREATE POLICY auth_patients ON medbook_v2.patient_profiles TO medbook_v2_auth USING (true) WITH CHECK (true);
CREATE POLICY auth_practitioners ON medbook_v2.practitioner_workspaces TO medbook_v2_auth USING (true) WITH CHECK (true);
CREATE POLICY auth_sessions ON medbook_v2.sessions TO medbook_v2_auth USING (true) WITH CHECK (true);
CREATE POLICY auth_challenges ON medbook_v2.email_challenges TO medbook_v2_auth USING (true) WITH CHECK (true);
CREATE POLICY auth_attempts ON medbook_v2.auth_attempts TO medbook_v2_auth USING (true) WITH CHECK (true);

-- The SECURITY DEFINER actor lookup runs as the migration owner. FORCE RLS
-- still applies to that owner on hosted PostgreSQL, so permit only the
-- current valid token to be resolved by that function.
CREATE POLICY actor_lookup_session ON medbook_v2.sessions FOR SELECT TO PUBLIC USING (
  token_hash=public.digest(current_setting('medbook.session_token', true), 'sha256')
  AND expires_at>now() AND revoked_at IS NULL
);
CREATE POLICY actor_lookup_user ON medbook_v2.users FOR SELECT TO PUBLIC USING (
  id IN (SELECT user_id FROM medbook_v2.sessions WHERE
    token_hash=public.digest(current_setting('medbook.session_token', true), 'sha256')
    AND expires_at>now() AND revoked_at IS NULL)
);

GRANT SELECT(id,email,name,phone,email_verified_at,suspended_at,created_at) ON medbook_v2.users TO medbook_v2_web;
GRANT SELECT ON medbook_v2.sessions TO medbook_v2_web;
GRANT SELECT ON medbook_v2.patient_profiles,medbook_v2.practitioner_workspaces,
  medbook_v2.services,medbook_v2.locations,medbook_v2.appointments TO medbook_v2_web;
CREATE POLICY own_user ON medbook_v2.users TO medbook_v2_web USING (id=medbook_v2.actor_id());
CREATE POLICY own_patient ON medbook_v2.patient_profiles TO medbook_v2_web USING (user_id=medbook_v2.actor_id());
CREATE POLICY own_practitioner ON medbook_v2.practitioner_workspaces TO medbook_v2_web USING (owner_user_id=medbook_v2.actor_id());
CREATE POLICY own_services ON medbook_v2.services TO medbook_v2_web USING (
  EXISTS (SELECT 1 FROM medbook_v2.practitioner_workspaces p WHERE p.id=practitioner_id AND p.owner_user_id=medbook_v2.actor_id())
);
CREATE POLICY own_locations ON medbook_v2.locations TO medbook_v2_web USING (
  EXISTS (SELECT 1 FROM medbook_v2.practitioner_workspaces p WHERE p.id=practitioner_id AND p.owner_user_id=medbook_v2.actor_id())
);
CREATE POLICY own_appointments ON medbook_v2.appointments TO medbook_v2_web USING (
  patient_user_id=medbook_v2.actor_id() OR
  EXISTS (SELECT 1 FROM medbook_v2.practitioner_workspaces p WHERE p.id=practitioner_id AND p.owner_user_id=medbook_v2.actor_id())
);
