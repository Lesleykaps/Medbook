ALTER TABLE medbook_v2.subscriptions
  ADD COLUMN cancel_at_period_end boolean NOT NULL DEFAULT false,
  ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
CREATE TABLE medbook_v2.subscription_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  practitioner_id uuid NOT NULL REFERENCES medbook_v2.practitioner_workspaces(id),
  actor_user_id uuid REFERENCES medbook_v2.users(id),
  kind text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE medbook_v2.subscription_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE medbook_v2.subscription_events FORCE ROW LEVEL SECURITY;
GRANT SELECT,INSERT ON medbook_v2.subscription_events TO medbook_v2_auth;
GRANT USAGE,SELECT ON SEQUENCE medbook_v2.subscription_events_id_seq TO medbook_v2_auth;
GRANT SELECT(cancel_at_period_end,updated_at) ON medbook_v2.subscriptions TO medbook_v2_auth;
CREATE POLICY auth_subscription_events ON medbook_v2.subscription_events TO medbook_v2_auth USING (true) WITH CHECK (true);
