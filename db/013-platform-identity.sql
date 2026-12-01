-- Operator identities and permissions are separate from all clinic accounts and sessions.
CREATE TABLE platform_operators (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 120),
  email text UNIQUE NOT NULL CHECK (email=lower(email) AND length(email) BETWEEN 3 AND 254),
  password_hash text NOT NULL,
  totp_encrypted text NOT NULL,
  last_totp_step bigint NOT NULL DEFAULT -1,
  disabled_at timestamptz,
  failure_count integer NOT NULL DEFAULT 0 CHECK (failure_count >= 0),
  failure_window timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE platform_operator_grants (
  operator_id uuid NOT NULL REFERENCES platform_operators(id),
  workspace_id uuid NOT NULL REFERENCES workspaces(id),
  role text NOT NULL CHECK (role IN ('verification','operations','finance','support','audit','security')),
  PRIMARY KEY (operator_id,workspace_id,role)
);
CREATE INDEX platform_grants_by_practice ON platform_operator_grants(workspace_id,role);
CREATE TABLE platform_recovery_codes (
  operator_id uuid NOT NULL REFERENCES platform_operators(id),
  code_hash text NOT NULL,
  used_at timestamptz,
  PRIMARY KEY(operator_id,code_hash)
);
CREATE TABLE platform_login_challenges (
  token_hash text PRIMARY KEY,
  operator_id uuid NOT NULL REFERENCES platform_operators(id),
  expires_at timestamptz NOT NULL
);
CREATE INDEX platform_challenges_owner ON platform_login_challenges(operator_id);
CREATE TABLE platform_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  operator_id uuid NOT NULL REFERENCES platform_operators(id),
  token_hash text UNIQUE NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_active_at timestamptz NOT NULL DEFAULT now(),
  verified_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now()+interval '8 hours',
  revoked_at timestamptz
);
CREATE INDEX platform_sessions_owner ON platform_sessions(operator_id,expires_at);
-- Keep an event even when a denied change rolls back or an operator loses access.
-- Only actor and target references are retained. Addresses, patient details and credentials stay out of events.
CREATE TABLE platform_audit_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  operator_id uuid,
  workspace_id uuid,
  action text NOT NULL CHECK (length(action) BETWEEN 1 AND 90),
  target text CHECK (length(target) BETWEEN 1 AND 150),
  outcome text NOT NULL CHECK (outcome IN ('allowed','denied')),
  reason text CHECK (length(reason) BETWEEN 1 AND 150),
  occurred_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX platform_audit_practice ON platform_audit_events(workspace_id,occurred_at DESC,id);
CREATE INDEX platform_audit_operator ON platform_audit_events(operator_id,occurred_at DESC);
CREATE FUNCTION protect_platform_event() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Platform audit entries are permanent' USING ERRCODE='23514'; END $$;
CREATE TRIGGER immutable_platform_event BEFORE UPDATE OR DELETE ON platform_audit_events
  FOR EACH ROW EXECUTE FUNCTION protect_platform_event();
CREATE TRIGGER retain_platform_audit BEFORE TRUNCATE ON platform_audit_events
  FOR EACH STATEMENT EXECUTE FUNCTION protect_platform_event();
CREATE TABLE platform_unknown_login_limit (
  bucket boolean PRIMARY KEY CHECK(bucket),
  attempts integer NOT NULL DEFAULT 0,
  window_start timestamptz NOT NULL DEFAULT now()
);
INSERT INTO platform_unknown_login_limit(bucket) VALUES(true);
