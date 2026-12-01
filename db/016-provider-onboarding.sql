-- Signup proves control of the address before a workspace, credential or session exists.
CREATE TABLE provider_signup_links (
  email text PRIMARY KEY CHECK (email=lower(btrim(email)) AND length(email) BETWEEN 3 AND 254),
  digest text NOT NULL UNIQUE,
  issued_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
CREATE INDEX provider_signup_expiry ON provider_signup_links(expires_at);

CREATE TABLE provider_onboarding (
  workspace_id uuid PRIMARY KEY REFERENCES workspaces,
  kind text CHECK (kind IN ('individual','clinic')),
  clinic_id text,
  doctor_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((kind IS NULL) = (clinic_id IS NULL)),
  CHECK (doctor_id IS NULL OR clinic_id IS NOT NULL),
  FOREIGN KEY (workspace_id,clinic_id) REFERENCES clinics,
  FOREIGN KEY (workspace_id,doctor_id) REFERENCES doctors
);

-- Existing private pilots retain their credential rules. Every self-service
-- practice requires both independent approvals and the exact approved snapshot,
-- including for tenant discovery, assisted bookings and direct reservations.
CREATE OR REPLACE FUNCTION medbook_credential_eligible(ws uuid,loc text,offering text) RETURNS boolean STABLE LANGUAGE sql AS $$
  SELECT NOT EXISTS (
    SELECT FROM platform_verification_cases v
    JOIN doctors held ON (held.workspace_id,held.id)=(v.workspace_id,v.doctor_id)
    JOIN doctors dest ON (dest.workspace_id,dest.practitioner_id)=(held.workspace_id,held.practitioner_id)
    WHERE v.workspace_id=ws AND dest.id=offering AND v.ever_approved
      AND (v.safety_hold OR v.state IN ('suspended','rejected') OR (v.expires_at IS NOT NULL AND v.expires_at<=statement_timestamp()))
  ) AND (
    (NOT EXISTS (SELECT FROM provider_onboarding o WHERE o.workspace_id=ws)
      AND NOT EXISTS (SELECT FROM platform_verification_cases v WHERE v.workspace_id=ws AND v.clinic_id=loc AND v.submitted_at IS NOT NULL
                      AND (v.doctor_id IS NULL OR v.doctor_id=offering)))
    OR (
      NOT EXISTS (SELECT FROM platform_verification_cases v WHERE v.workspace_id=ws AND v.clinic_id=loc AND v.submitted_at IS NOT NULL
                  AND (v.doctor_id IS NULL OR v.doctor_id=offering) AND (v.state<>'approved' OR v.expires_at<=statement_timestamp()))
      AND EXISTS (SELECT FROM directory_snapshot_offerings p WHERE p.workspace_id=ws AND p.doctor_id=offering)
      AND NOT EXISTS (
        SELECT FROM provider_onboarding o WHERE o.workspace_id=ws AND (
          o.doctor_id IS NULL
          OR NOT EXISTS (SELECT FROM platform_verification_cases f WHERE f.workspace_id=ws AND f.clinic_id=loc AND f.kind='facility'
                          AND f.state='approved' AND NOT f.safety_hold AND f.expires_at>statement_timestamp())
          OR NOT EXISTS (SELECT FROM platform_verification_cases d WHERE d.workspace_id=ws AND d.clinic_id=loc AND d.doctor_id=offering
                          AND d.kind='provider' AND d.state='approved' AND NOT d.safety_hold AND d.expires_at>statement_timestamp())
        )
      )
    )
  )
$$;
