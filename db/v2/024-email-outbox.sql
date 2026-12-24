CREATE TABLE medbook_v2.email_outbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_kind text NOT NULL CHECK (source_kind IN ('booking','verification','billing','payment','reminder')),
  source_id text NOT NULL CHECK (length(source_id) BETWEEN 1 AND 200),
  recipient_email text NOT NULL CHECK (recipient_email=lower(recipient_email) AND length(recipient_email)<=320),
  subject text NOT NULL CHECK (length(subject) BETWEEN 1 AND 200),
  body text NOT NULL CHECK (length(body) BETWEEN 1 AND 4000),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','sent','failed')),
  attempts smallint NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 6),
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  last_http_status smallint,
  provider_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz,
  UNIQUE(source_kind,source_id)
);
CREATE INDEX email_outbox_due ON medbook_v2.email_outbox(next_attempt_at) WHERE status='pending';
ALTER TABLE medbook_v2.email_outbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE medbook_v2.email_outbox FORCE ROW LEVEL SECURITY;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medbook_v2_mailer') THEN
    CREATE ROLE medbook_v2_mailer NOLOGIN;
  END IF;
END $$;
GRANT USAGE ON SCHEMA medbook_v2 TO medbook_v2_mailer;
GRANT INSERT ON medbook_v2.email_outbox TO medbook_v2_auth;
GRANT SELECT,UPDATE(status,attempts,next_attempt_at,last_http_status,provider_id,sent_at)
  ON medbook_v2.email_outbox TO medbook_v2_mailer;
CREATE POLICY auth_email_outbox_insert ON medbook_v2.email_outbox FOR INSERT TO medbook_v2_auth WITH CHECK (true);
CREATE POLICY mailer_email_outbox_select ON medbook_v2.email_outbox FOR SELECT TO medbook_v2_mailer USING (true);
CREATE POLICY mailer_email_outbox_update ON medbook_v2.email_outbox FOR UPDATE TO medbook_v2_mailer USING (true) WITH CHECK (true);
