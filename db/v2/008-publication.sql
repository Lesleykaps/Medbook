ALTER TABLE medbook_v2.practitioner_workspaces ADD COLUMN verification_status text NOT NULL DEFAULT 'pending'
  CHECK (verification_status IN ('pending','submitted','changes_requested','approved','rejected'));
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medbook_v2_public') THEN
    CREATE ROLE medbook_v2_public NOLOGIN;
  END IF;
END $$;
GRANT USAGE ON SCHEMA medbook_v2 TO medbook_v2_public;
GRANT INSERT,UPDATE ON medbook_v2.subscriptions TO medbook_v2_auth;
CREATE POLICY auth_subscription_writes ON medbook_v2.subscriptions TO medbook_v2_auth USING (true) WITH CHECK (true);

GRANT SELECT(id,slug,profession_id,title,biography,public_name,booking_notice_hours,cancellation_notice_hours,accepts_new_patients)
  ON medbook_v2.practitioner_workspaces TO medbook_v2_public;
GRANT SELECT(id,suspended_at) ON medbook_v2.users TO medbook_v2_public;
GRANT SELECT ON medbook_v2.sessions TO medbook_v2_public;
GRANT SELECT(practitioner_id,status,trial_started_at,trial_ends_at,period_ends_at)
  ON medbook_v2.subscriptions TO medbook_v2_public;
GRANT SELECT(id,slug,name,active) ON medbook_v2.professions TO medbook_v2_public;
GRANT SELECT(id,profession_id,slug,name) ON medbook_v2.specialties TO medbook_v2_public;
GRANT SELECT(id,practitioner_id,name,description,duration_minutes,fee_minor,currency,active)
  ON medbook_v2.services TO medbook_v2_public;
GRANT SELECT(id,practitioner_id,weekday,starts_local,ends_local,timezone)
  ON medbook_v2.availability_rules TO medbook_v2_public;
CREATE POLICY public_entitlement ON medbook_v2.subscriptions FOR SELECT TO medbook_v2_public USING (
  (status='trial_active' AND trial_ends_at>now()) OR
  (status='active' AND period_ends_at>now())
);
CREATE POLICY public_practitioner ON medbook_v2.practitioner_workspaces FOR SELECT TO medbook_v2_public USING (
  verification_status='approved' AND publication_enabled AND suspended_at IS NULL
  AND EXISTS (SELECT 1 FROM medbook_v2.users u WHERE u.id=owner_user_id AND u.suspended_at IS NULL)
  AND public_name IS NOT NULL AND title IS NOT NULL AND profession_id IS NOT NULL
  AND EXISTS (SELECT 1 FROM medbook_v2.subscriptions s WHERE s.practitioner_id=id)
);
CREATE POLICY public_active_user ON medbook_v2.users FOR SELECT TO medbook_v2_public USING (suspended_at IS NULL);
CREATE POLICY public_profession ON medbook_v2.professions FOR SELECT TO medbook_v2_public USING (active);
CREATE POLICY public_specialty ON medbook_v2.specialties FOR SELECT TO medbook_v2_public USING (true);
CREATE POLICY public_service ON medbook_v2.services FOR SELECT TO medbook_v2_public USING (
  active AND EXISTS (SELECT 1 FROM medbook_v2.practitioner_workspaces p WHERE p.id=practitioner_id)
);
CREATE POLICY public_availability ON medbook_v2.availability_rules FOR SELECT TO medbook_v2_public USING (
  EXISTS (SELECT 1 FROM medbook_v2.practitioner_workspaces p WHERE p.id=practitioner_id)
);
