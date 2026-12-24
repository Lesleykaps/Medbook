CREATE TABLE medbook_v2.plans (
  code text PRIMARY KEY CHECK (code='medbook-pro'),
  amount_minor integer NOT NULL CHECK (amount_minor=4000),
  currency text NOT NULL CHECK (currency='USD'),
  billing_period text NOT NULL CHECK (billing_period='month'),
  trial_days integer NOT NULL CHECK (trial_days=14),
  active boolean NOT NULL DEFAULT true
);
ALTER TABLE medbook_v2.plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE medbook_v2.plans FORCE ROW LEVEL SECURITY;
INSERT INTO medbook_v2.plans(code,amount_minor,currency,billing_period,trial_days)
VALUES('medbook-pro',4000,'USD','month',14);
ALTER TABLE medbook_v2.subscriptions ADD COLUMN plan_code text NOT NULL DEFAULT 'medbook-pro'
  REFERENCES medbook_v2.plans(code);
GRANT SELECT ON medbook_v2.plans TO medbook_v2_auth,medbook_v2_web,medbook_v2_public;
CREATE POLICY auth_plan ON medbook_v2.plans FOR SELECT TO medbook_v2_auth USING (true);
CREATE POLICY web_plan ON medbook_v2.plans FOR SELECT TO medbook_v2_web USING (active);
CREATE POLICY public_plan ON medbook_v2.plans FOR SELECT TO medbook_v2_public USING (active);
