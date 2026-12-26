ALTER TABLE medbook_v2.specialties ADD COLUMN active boolean NOT NULL DEFAULT true;
GRANT SELECT(active) ON medbook_v2.specialties TO medbook_v2_public,medbook_v2_web;
DROP POLICY public_specialty ON medbook_v2.specialties;
CREATE POLICY public_specialty ON medbook_v2.specialties FOR SELECT TO medbook_v2_public USING(active);
DROP POLICY web_specialties ON medbook_v2.specialties;
CREATE POLICY web_specialties ON medbook_v2.specialties FOR SELECT TO medbook_v2_web USING(active);
GRANT INSERT,UPDATE(active,name) ON medbook_v2.professions,medbook_v2.specialties TO medbook_v2_auth;
CREATE POLICY auth_profession_manage ON medbook_v2.professions FOR ALL TO medbook_v2_auth USING(true) WITH CHECK(true);
CREATE POLICY auth_specialty_manage ON medbook_v2.specialties FOR ALL TO medbook_v2_auth USING(true) WITH CHECK(true);

CREATE TABLE medbook_v2.verification_requirements (
  profession_id uuid PRIMARY KEY REFERENCES medbook_v2.professions(id),
  required_clean_credentials smallint NOT NULL DEFAULT 1 CHECK(required_clean_credentials BETWEEN 1 AND 3),
  updated_by uuid REFERENCES medbook_v2.users(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO medbook_v2.verification_requirements(profession_id) SELECT id FROM medbook_v2.professions;
CREATE TABLE medbook_v2.support_cases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_user_id uuid NOT NULL REFERENCES medbook_v2.users(id),
  category text NOT NULL CHECK(category IN ('support','complaint')),
  subject text NOT NULL CHECK(length(trim(subject)) BETWEEN 5 AND 160),
  detail text NOT NULL CHECK(length(trim(detail)) BETWEEN 10 AND 3000),
  status text NOT NULL DEFAULT 'open' CHECK(status IN ('open','in_progress','resolved')),
  admin_note text,
  handled_by uuid REFERENCES medbook_v2.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE medbook_v2.account_action_history (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_user_id uuid NOT NULL REFERENCES medbook_v2.users(id),
  target_user_id uuid REFERENCES medbook_v2.users(id),
  practitioner_id uuid REFERENCES medbook_v2.practitioner_workspaces(id),
  action text NOT NULL,
  note text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK((target_user_id IS NULL) <> (practitioner_id IS NULL))
);
ALTER TABLE medbook_v2.verification_requirements ENABLE ROW LEVEL SECURITY;
ALTER TABLE medbook_v2.verification_requirements FORCE ROW LEVEL SECURITY;
ALTER TABLE medbook_v2.support_cases ENABLE ROW LEVEL SECURITY;
ALTER TABLE medbook_v2.support_cases FORCE ROW LEVEL SECURITY;
ALTER TABLE medbook_v2.account_action_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE medbook_v2.account_action_history FORCE ROW LEVEL SECURITY;
GRANT SELECT,INSERT,UPDATE ON medbook_v2.verification_requirements,medbook_v2.support_cases,
  medbook_v2.account_action_history TO medbook_v2_auth;
GRANT USAGE,SELECT ON SEQUENCE medbook_v2.account_action_history_id_seq TO medbook_v2_auth;
CREATE POLICY auth_requirements ON medbook_v2.verification_requirements TO medbook_v2_auth USING(true) WITH CHECK(true);
CREATE POLICY auth_cases ON medbook_v2.support_cases TO medbook_v2_auth USING(true) WITH CHECK(true);
CREATE POLICY auth_account_history ON medbook_v2.account_action_history TO medbook_v2_auth USING(true) WITH CHECK(true);
