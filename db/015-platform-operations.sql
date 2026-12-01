-- Operational cases hold predefined categories and outcomes. Clinical narratives stay outside this queue.
CREATE TABLE platform_support_cases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces,
  opened_by text NOT NULL,
  request_key uuid NOT NULL,
  topic text NOT NULL CHECK (topic IN ('booking_access','billing_query','listing_accuracy','clinical_complaint','privacy_incident','service_outage')),
  state text NOT NULL DEFAULT 'open' CHECK (state IN ('open','in_progress','escalated','resolved')),
  assigned_to uuid REFERENCES platform_operators(id),
  resolution text CHECK (resolution IN ('guidance_provided','service_restored','listing_corrected','referred_to_clinic','privacy_reviewed')),
  revision integer NOT NULL DEFAULT 1 CHECK (revision>0),
  opened_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(workspace_id,opened_by,request_key),
  FOREIGN KEY (workspace_id,opened_by) REFERENCES accounts,
  CHECK ((state='resolved')=(resolution IS NOT NULL))
);
CREATE INDEX platform_cases_queue ON platform_support_cases(workspace_id,state,updated_at DESC);

-- A finance operator acts through one explicitly linked, independently granted ledger identity.
CREATE TABLE platform_finance_links (
  operator_id uuid PRIMARY KEY REFERENCES platform_operators(id),
  reviewer_workspace uuid NOT NULL,
  reviewer_account text NOT NULL,
  UNIQUE(reviewer_workspace,reviewer_account),
  FOREIGN KEY(reviewer_workspace,reviewer_account) REFERENCES accounts
);

-- Clinic FAQ revisions are independent of the credential and appointment records.
CREATE TABLE platform_faq_revisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL,
  clinic_id text NOT NULL,
  topic text NOT NULL CHECK(topic IN ('arrival','access','payment')),
  answer text NOT NULL CHECK(length(btrim(answer)) BETWEEN 10 AND 500),
  author uuid NOT NULL REFERENCES platform_operators(id),
  state text NOT NULL DEFAULT 'submitted' CHECK(state IN ('submitted','published','declined','retired')),
  submitted_at timestamptz NOT NULL DEFAULT now(),
  reviewed_by uuid REFERENCES platform_operators(id),
  reviewed_at timestamptz,
  FOREIGN KEY(workspace_id,clinic_id) REFERENCES clinics,
  CHECK((state='submitted')=(reviewed_at IS NULL)),
  CHECK((reviewed_at IS NULL)=(reviewed_by IS NULL)),
  CHECK(reviewed_by IS DISTINCT FROM author)
);
CREATE UNIQUE INDEX platform_faq_pending ON platform_faq_revisions(workspace_id,clinic_id,topic) WHERE state='submitted';
CREATE UNIQUE INDEX platform_faq_public ON platform_faq_revisions(workspace_id,clinic_id,topic) WHERE state='published';
