ALTER TABLE medbook_v2.email_outbox
  ADD COLUMN delivery_status text NOT NULL DEFAULT 'awaiting' CHECK (delivery_status IN ('awaiting','delivered','delayed','bounced','suppressed','failed','complained')),
  ADD COLUMN delivery_event_at timestamptz;
CREATE UNIQUE INDEX email_outbox_provider_id ON medbook_v2.email_outbox(provider_id) WHERE provider_id IS NOT NULL;
CREATE TABLE medbook_v2.email_delivery_events (
  webhook_id text PRIMARY KEY CHECK (length(webhook_id) BETWEEN 1 AND 200),
  provider_id text NOT NULL,
  delivery_status text NOT NULL CHECK (delivery_status IN ('delivered','delayed','bounced','suppressed','failed','complained')),
  occurred_at timestamptz NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX email_delivery_events_provider ON medbook_v2.email_delivery_events(provider_id,occurred_at DESC);
ALTER TABLE medbook_v2.email_delivery_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE medbook_v2.email_delivery_events FORCE ROW LEVEL SECURITY;
GRANT SELECT,INSERT ON medbook_v2.email_delivery_events TO medbook_v2_mailer;
GRANT UPDATE(delivery_status,delivery_event_at) ON medbook_v2.email_outbox TO medbook_v2_mailer;
CREATE POLICY mailer_delivery_events ON medbook_v2.email_delivery_events TO medbook_v2_mailer USING (true) WITH CHECK (true);
