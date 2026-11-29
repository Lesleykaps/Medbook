CREATE TABLE pilot_logins (
  workspace_id uuid NOT NULL,
  account_id text NOT NULL,
  email text NOT NULL UNIQUE CHECK (email = lower(btrim(email))),
  password_hash text,
  invite_hash text UNIQUE,
  invite_expires_at timestamptz,
  failed_attempts integer NOT NULL DEFAULT 0,
  attempt_window timestamptz,
  PRIMARY KEY (workspace_id, account_id),
  FOREIGN KEY (workspace_id, account_id) REFERENCES accounts,
  CHECK ((invite_hash IS NULL) = (invite_expires_at IS NULL))
);
