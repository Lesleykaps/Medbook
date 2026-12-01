-- A clinic and each clinician/offering need independent publication decisions.
-- The clinic roster and demo workspaces are private by default.
CREATE TABLE clinic_publications (
  workspace_id uuid NOT NULL,
  clinic_id text NOT NULL,
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND slug <> 'workspace'),
  approved_name text NOT NULL,
  approved_city text NOT NULL,
  approval_reference text NOT NULL CHECK (btrim(approval_reference) <> ''),
  approved_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL CHECK (expires_at > approved_at),
  withdrawn_at timestamptz,
  review_fixture boolean NOT NULL DEFAULT false,
  PRIMARY KEY (workspace_id,clinic_id),
  FOREIGN KEY (workspace_id,clinic_id) REFERENCES clinics
);

CREATE TABLE provider_publications (
  workspace_id uuid NOT NULL,
  clinic_id text NOT NULL,
  doctor_id text NOT NULL,
  slug text NOT NULL CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  approved_fields jsonb NOT NULL CHECK (jsonb_typeof(approved_fields) = 'object'),
  approval_reference text NOT NULL CHECK (btrim(approval_reference) <> ''),
  approved_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL CHECK (expires_at > approved_at),
  withdrawn_at timestamptz,
  PRIMARY KEY (workspace_id,doctor_id),
  UNIQUE (workspace_id,clinic_id,slug),
  FOREIGN KEY (workspace_id,clinic_id) REFERENCES clinic_publications,
  FOREIGN KEY (workspace_id,doctor_id) REFERENCES doctor_profiles
);

-- This allowlist is also the snapshot presented to a publisher. A change to any
-- approved field, offering, or clinic affiliation takes the old listing offline.
CREATE VIEW directory_publication_facts AS
SELECT p.workspace_id, d.clinic_id, p.doctor_id, p.slug AS private_slug, p.visit_type_id,
  jsonb_build_object(
    'doctor', a.name, 'speciality', d.speciality, 'discipline', p.discipline,
    'biography', p.biography, 'qualifications', p.qualifications, 'languages', p.languages,
    'portrait', p.portrait, 'visit', v.name, 'minutes', v.minutes,
    'fee_cents', v.fee_cents, 'currency', v.currency, 'offering', v.id
  ) AS fields
FROM doctor_profiles p
JOIN doctors d ON (d.workspace_id,d.id)=(p.workspace_id,p.doctor_id)
JOIN accounts a ON (a.workspace_id,a.id)=(p.workspace_id,p.doctor_id)
JOIN visit_types v ON (v.workspace_id,v.doctor_id,v.id)=(p.workspace_id,p.doctor_id,p.visit_type_id);

CREATE VIEW published_directory_offerings AS
SELECT f.workspace_id, f.private_slug, f.visit_type_id, f.doctor_id,
  cp.slug AS clinic_key, pp.slug, cp.approved_name AS clinic, cp.approved_city AS city,
  cp.review_fixture, pp.approved_fields - 'offering' AS display
FROM clinic_publications cp
JOIN workspaces w ON w.id=cp.workspace_id AND NOT w.demo
JOIN clinics c ON (c.workspace_id,c.id)=(cp.workspace_id,cp.clinic_id)
  AND (c.name,c.city)=(cp.approved_name,cp.approved_city)
JOIN provider_publications pp ON (pp.workspace_id,pp.clinic_id)=(cp.workspace_id,cp.clinic_id)
JOIN directory_publication_facts f ON (f.workspace_id,f.clinic_id,f.doctor_id)=(pp.workspace_id,pp.clinic_id,pp.doctor_id)
  AND f.fields=pp.approved_fields
WHERE cp.approved_at<=now() AND now()<cp.expires_at AND cp.withdrawn_at IS NULL
  AND pp.approved_at<=now() AND now()<pp.expires_at AND pp.withdrawn_at IS NULL;
