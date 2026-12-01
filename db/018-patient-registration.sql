-- A link authorizes registration for one published offering. No patient record
-- or password exists until the mailbox holder has redeemed it.
CREATE TABLE patient_signup_links (
  digest text PRIMARY KEY,
  email text NOT NULL CHECK (email=lower(btrim(email)) AND length(email) BETWEEN 3 AND 254),
  workspace_id uuid NOT NULL, clinic_id text NOT NULL, doctor_id text NOT NULL, visit_type_id text NOT NULL,
  clinic_slug text NOT NULL, provider_slug text NOT NULL,
  issued_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL,
  UNIQUE (email,workspace_id,doctor_id),
  FOREIGN KEY (workspace_id,clinic_id) REFERENCES clinics ON DELETE CASCADE,
  FOREIGN KEY (workspace_id,visit_type_id,doctor_id) REFERENCES visit_types(workspace_id,id,doctor_id) ON DELETE CASCADE
);
CREATE INDEX patient_signup_expiry ON patient_signup_links(expires_at);

-- One credential can authenticate a distinct patient account in each practice.
-- Appointment, diary, contact preference and session keys remain practice-scoped.
CREATE TABLE patient_clinic_memberships (
  login_workspace uuid NOT NULL, login_account text NOT NULL,
  workspace_id uuid NOT NULL, account_id text NOT NULL, entry_clinic_id text NOT NULL, review_fixture boolean NOT NULL,
  PRIMARY KEY (workspace_id,account_id),
  UNIQUE (login_workspace,login_account,workspace_id),
  CHECK (workspace_id <> login_workspace OR account_id=login_account),
  FOREIGN KEY (login_workspace,login_account) REFERENCES pilot_logins(workspace_id,account_id),
  FOREIGN KEY (workspace_id,account_id) REFERENCES accounts,
  FOREIGN KEY (workspace_id,entry_clinic_id) REFERENCES clinics
);

CREATE VIEW patient_login_scope AS
SELECT l.workspace_id,l.account_id,l.workspace_id AS login_workspace,l.account_id AS login_account,l.email,l.email_verified_at
FROM pilot_logins l JOIN accounts a ON (a.workspace_id,a.id)=(l.workspace_id,l.account_id)
WHERE a.role='patient' AND a.disabled_at IS NULL
UNION ALL
SELECT m.workspace_id,m.account_id,m.login_workspace,m.login_account,l.email,l.email_verified_at
FROM patient_clinic_memberships m
JOIN accounts a ON (a.workspace_id,a.id)=(m.workspace_id,m.account_id)
JOIN pilot_logins l ON (l.workspace_id,l.account_id)=(m.login_workspace,m.login_account)
JOIN accounts owner ON (owner.workspace_id,owner.id)=(l.workspace_id,l.account_id)
WHERE m.workspace_id<>m.login_workspace AND a.role='patient' AND a.disabled_at IS NULL AND owner.role='patient' AND owner.disabled_at IS NULL;

-- An invited account keeps the clinic's private directory. Joining a clinic
-- from the marketplace grants access only to offerings it currently publishes.
CREATE FUNCTION medbook_patient_can_discover(ws uuid,patient text,offering text) RETURNS boolean
STABLE LANGUAGE sql AS $$
  SELECT NOT EXISTS (SELECT FROM patient_clinic_memberships m WHERE (m.workspace_id,m.account_id)=(ws,patient))
    OR EXISTS (SELECT FROM patient_clinic_memberships m JOIN published_directory_offerings p
      ON p.workspace_id=m.workspace_id AND p.review_fixture=m.review_fixture
      WHERE (m.workspace_id,m.account_id)=(ws,patient) AND p.doctor_id=offering)
$$;
