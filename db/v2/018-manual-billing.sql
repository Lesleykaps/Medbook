CREATE TABLE medbook_v2.billing_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  payment_instructions text NOT NULL CHECK (length(trim(payment_instructions)) BETWEEN 20 AND 3000),
  configured_by uuid NOT NULL REFERENCES medbook_v2.users(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE medbook_v2.subscription_invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_number text NOT NULL UNIQUE,
  practitioner_id uuid NOT NULL REFERENCES medbook_v2.practitioner_workspaces(id),
  cycle_key timestamptz NOT NULL,
  amount_minor integer NOT NULL CHECK (amount_minor=4000),
  currency text NOT NULL CHECK (currency='USD'),
  status text NOT NULL DEFAULT 'outstanding' CHECK (status IN ('outstanding','paid','void')),
  issued_at timestamptz NOT NULL DEFAULT now(),
  paid_at timestamptz,
  UNIQUE(practitioner_id,cycle_key)
);
CREATE TABLE medbook_v2.payment_submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id uuid NOT NULL REFERENCES medbook_v2.subscription_invoices(id),
  payment_reference text NOT NULL CHECK (length(trim(payment_reference)) BETWEEN 6 AND 120),
  note text CHECK (length(note)<=1000),
  status text NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted','approved','rejected')),
  submitted_at timestamptz NOT NULL DEFAULT now(),
  reviewed_by uuid REFERENCES medbook_v2.users(id),
  reviewed_at timestamptz,
  review_note text CHECK (length(review_note)<=1000)
);
CREATE UNIQUE INDEX payment_reference_live ON medbook_v2.payment_submissions(lower(payment_reference))
  WHERE status IN ('submitted','approved');
CREATE UNIQUE INDEX payment_one_approved_per_invoice ON medbook_v2.payment_submissions(invoice_id)
  WHERE status='approved';
CREATE TABLE medbook_v2.subscription_receipts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  receipt_number text NOT NULL UNIQUE,
  invoice_id uuid NOT NULL UNIQUE REFERENCES medbook_v2.subscription_invoices(id),
  payment_submission_id uuid NOT NULL UNIQUE REFERENCES medbook_v2.payment_submissions(id),
  period_starts_at timestamptz NOT NULL,
  period_ends_at timestamptz NOT NULL,
  amount_minor integer NOT NULL CHECK(amount_minor=4000),
  currency text NOT NULL CHECK(currency='USD'),
  issued_at timestamptz NOT NULL DEFAULT now(),
  CHECK(period_ends_at>period_starts_at)
);
CREATE TABLE medbook_v2.billing_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  practitioner_id uuid NOT NULL REFERENCES medbook_v2.practitioner_workspaces(id),
  kind text NOT NULL,
  cycle_key timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(practitioner_id,kind,cycle_key)
);
ALTER TABLE medbook_v2.billing_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE medbook_v2.billing_settings FORCE ROW LEVEL SECURITY;
ALTER TABLE medbook_v2.subscription_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE medbook_v2.subscription_invoices FORCE ROW LEVEL SECURITY;
ALTER TABLE medbook_v2.payment_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE medbook_v2.payment_submissions FORCE ROW LEVEL SECURITY;
ALTER TABLE medbook_v2.subscription_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE medbook_v2.subscription_receipts FORCE ROW LEVEL SECURITY;
ALTER TABLE medbook_v2.billing_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE medbook_v2.billing_notifications FORCE ROW LEVEL SECURITY;
GRANT SELECT,INSERT,UPDATE ON medbook_v2.billing_settings,medbook_v2.subscription_invoices,
  medbook_v2.payment_submissions,medbook_v2.subscription_receipts,medbook_v2.billing_notifications TO medbook_v2_auth;
CREATE POLICY auth_billing_settings ON medbook_v2.billing_settings TO medbook_v2_auth USING(true) WITH CHECK(true);
CREATE POLICY auth_invoices ON medbook_v2.subscription_invoices TO medbook_v2_auth USING(true) WITH CHECK(true);
CREATE POLICY auth_payments ON medbook_v2.payment_submissions TO medbook_v2_auth USING(true) WITH CHECK(true);
CREATE POLICY auth_receipts ON medbook_v2.subscription_receipts TO medbook_v2_auth USING(true) WITH CHECK(true);
CREATE POLICY auth_billing_notices ON medbook_v2.billing_notifications TO medbook_v2_auth USING(true) WITH CHECK(true);
