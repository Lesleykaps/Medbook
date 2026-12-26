CREATE TABLE medbook_v2.notification_preferences (
  user_id uuid PRIMARY KEY REFERENCES medbook_v2.users(id),
  email_booking_updates boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE medbook_v2.notification_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE medbook_v2.notification_preferences FORCE ROW LEVEL SECURITY;
GRANT SELECT,INSERT,UPDATE ON medbook_v2.notification_preferences TO medbook_v2_auth;
CREATE POLICY auth_notification_preferences ON medbook_v2.notification_preferences TO medbook_v2_auth
  USING (true) WITH CHECK (true);
