-- Subscription accounting is independent of consultation payments. An existing
-- workspace acquires billing terms only when its named owner enrolls.
CREATE TABLE billing_plan_versions (
  id text PRIMARY KEY, code text NOT NULL, version integer NOT NULL CHECK(version>0),
  name text NOT NULL, amount_cents integer CHECK(amount_cents>=0), currency text NOT NULL CHECK(currency='USD'),
  interval_months integer NOT NULL DEFAULT 1 CHECK(interval_months=1),
  seat_limit integer CHECK(seat_limit>0), branch_limit integer CHECK(branch_limit>0),
  reception_enabled boolean NOT NULL, UNIQUE(code,version), UNIQUE(code,id)
);
INSERT INTO billing_plan_versions(id,code,version,name,amount_cents,currency,seat_limit,branch_limit,reception_enabled) VALUES
 ('basic-1','basic',1,'Basic',0,'USD',1,1,false),
 ('professional-1','professional',1,'Professional',2000,'USD',1,1,true),
 ('clinic-1','clinic',1,'Clinic',6000,'USD',5,2,true),
 ('enterprise-1','enterprise',1,'Enterprise',NULL,'USD',NULL,NULL,true);
CREATE TABLE billing_plan_catalog (
  code text PRIMARY KEY, plan_version text NOT NULL, FOREIGN KEY(code,plan_version) REFERENCES billing_plan_versions(code,id)
);
INSERT INTO billing_plan_catalog SELECT code,id FROM billing_plan_versions;
CREATE TABLE practice_subscriptions (
  workspace_id uuid PRIMARY KEY REFERENCES workspaces,
  billing_name text CHECK(billing_name=btrim(billing_name) AND length(billing_name) BETWEEN 1 AND 120),
  plan_version text NOT NULL REFERENCES billing_plan_versions,
  term_kind text NOT NULL CHECK(term_kind IN ('trial','active')),
  period_start timestamptz NOT NULL, period_end timestamptz,
  next_plan_version text REFERENCES billing_plan_versions, next_start timestamptz, next_end timestamptz,
  cancel_at_end boolean NOT NULL DEFAULT false, suspended_at timestamptz,
  revision integer NOT NULL DEFAULT 1,
  CHECK(period_end IS NULL OR period_start < period_end),
  CHECK(term_kind <> 'trial' OR period_end IS NOT NULL),
  CHECK((next_plan_version IS NULL)=(next_start IS NULL)),
  CHECK(next_end IS NULL OR next_start IS NOT NULL AND next_start<next_end),
  CHECK(next_start IS NULL OR period_end IS NOT NULL AND next_start=period_end)
);
CREATE VIEW billing_subscription_access AS
 WITH effective AS (
  SELECT s.workspace_id,s.cancel_at_end,s.suspended_at,s.revision,
    CASE WHEN s.next_start<=statement_timestamp() THEN s.next_plan_version ELSE s.plan_version END AS plan_version,
    CASE WHEN s.next_start<=statement_timestamp() THEN 'active' ELSE s.term_kind END AS term_kind,
    CASE WHEN s.next_start<=statement_timestamp() THEN s.next_start ELSE s.period_start END AS period_start,
    CASE WHEN s.next_start<=statement_timestamp() THEN s.next_end ELSE s.period_end END AS period_end
  FROM practice_subscriptions s)
 SELECT e.*,p.code,p.name,p.amount_cents,p.currency,p.seat_limit,p.branch_limit,p.reception_enabled,
 CASE WHEN e.suspended_at IS NOT NULL THEN 'suspended'
      WHEN e.period_end IS NULL OR statement_timestamp()<e.period_end THEN e.term_kind
      WHEN e.cancel_at_end THEN 'cancelled'
      WHEN statement_timestamp()<e.period_end+interval '2 days' THEN 'past_due'
      WHEN statement_timestamp()<e.period_end+interval '7 days' THEN 'grace' ELSE 'expired' END AS status
 FROM effective e JOIN billing_plan_versions p ON p.id=e.plan_version;

-- Membership is provisioned outside clinic administration. A reviewer works in
-- a separate workspace and receives access to explicitly assigned ledgers only.
CREATE TABLE billing_reviewers (
 reviewer_workspace uuid NOT NULL, reviewer_account text NOT NULL, workspace_id uuid NOT NULL REFERENCES workspaces,
 may_suspend boolean NOT NULL DEFAULT false,
 PRIMARY KEY(reviewer_workspace,reviewer_account,workspace_id),
 FOREIGN KEY(reviewer_workspace,reviewer_account) REFERENCES accounts, CHECK(reviewer_workspace<>workspace_id)
);
CREATE SEQUENCE billing_invoice_seq;
CREATE SEQUENCE billing_receipt_seq;
CREATE TABLE billing_invoices (
 number text PRIMARY KEY DEFAULT ('INV-'||nextval('billing_invoice_seq')::text),
 workspace_id uuid NOT NULL REFERENCES practice_subscriptions,
 plan_version text NOT NULL REFERENCES billing_plan_versions, issued_by text NOT NULL,
 bill_to text NOT NULL, issued_at timestamptz NOT NULL DEFAULT statement_timestamp(),
 due_at timestamptz NOT NULL DEFAULT statement_timestamp()+interval '14 days',
 total_cents integer NOT NULL CHECK(total_cents>0), currency text NOT NULL CHECK(currency='USD'),
 status text NOT NULL DEFAULT 'open' CHECK(status IN ('open','paid','void')),
 request_key uuid NOT NULL, FOREIGN KEY(workspace_id,issued_by) REFERENCES accounts,
 UNIQUE(workspace_id,request_key), UNIQUE(workspace_id,number)
);
CREATE UNIQUE INDEX billing_one_open_invoice ON billing_invoices(workspace_id) WHERE status='open';
CREATE INDEX billing_invoice_history ON billing_invoices(workspace_id,issued_at DESC);
CREATE TABLE billing_invoice_requests (
 workspace_id uuid NOT NULL, request_key uuid NOT NULL, invoice_number text NOT NULL,
 PRIMARY KEY(workspace_id,request_key), FOREIGN KEY(workspace_id,invoice_number) REFERENCES billing_invoices(workspace_id,number)
);
CREATE TABLE billing_invoice_items (
 invoice_number text NOT NULL REFERENCES billing_invoices, line integer NOT NULL CHECK(line>0),
 description text NOT NULL, quantity integer NOT NULL CHECK(quantity>0), unit_cents integer NOT NULL CHECK(unit_cents>=0),
 PRIMARY KEY(invoice_number,line)
);
CREATE TABLE billing_proofs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace_id uuid NOT NULL, invoice_number text NOT NULL,
 submitted_by text NOT NULL, submitted_at timestamptz NOT NULL DEFAULT statement_timestamp(), request_key uuid NOT NULL,
 method text NOT NULL CHECK(method IN ('bank','mobile')), payment_reference text NOT NULL,
 amount_cents integer NOT NULL CHECK(amount_cents>0), currency text NOT NULL CHECK(currency IN ('USD','ZWG')),
 status text NOT NULL CHECK(status IN ('pending','exception','verified')), reason text,
 FOREIGN KEY(workspace_id,invoice_number) REFERENCES billing_invoices(workspace_id,number),
 FOREIGN KEY(workspace_id,submitted_by) REFERENCES accounts,
 UNIQUE(workspace_id,request_key), UNIQUE(workspace_id,invoice_number,id)
);
CREATE UNIQUE INDEX billing_one_pending_proof ON billing_proofs(invoice_number) WHERE status='pending';
CREATE TABLE billing_checks (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, proof_id uuid NOT NULL REFERENCES billing_proofs,
 reviewer_workspace uuid NOT NULL, reviewer_account text NOT NULL, recorded_at timestamptz NOT NULL DEFAULT statement_timestamp(),
 observed_method text NOT NULL CHECK(observed_method IN ('bank','mobile')), observed_reference text NOT NULL, observed_cents integer NOT NULL CHECK(observed_cents>0),
 observed_currency text NOT NULL CHECK(observed_currency IN ('USD','ZWG')), outcome text NOT NULL,
 FOREIGN KEY(reviewer_workspace,reviewer_account) REFERENCES accounts
);
CREATE TABLE billing_receipts (
 number text PRIMARY KEY DEFAULT ('RCT-'||nextval('billing_receipt_seq')::text),
 workspace_id uuid NOT NULL, invoice_number text NOT NULL UNIQUE, proof_id uuid NOT NULL UNIQUE,
 reviewer_workspace uuid NOT NULL, reviewer_account text NOT NULL, issued_at timestamptz NOT NULL DEFAULT statement_timestamp(),
 method text NOT NULL CHECK(method IN ('bank','mobile')), payment_reference text NOT NULL,
 amount_cents integer NOT NULL CHECK(amount_cents>0), currency text NOT NULL CHECK(currency='USD'),
 covers_from timestamptz NOT NULL, covers_until timestamptz NOT NULL CHECK(covers_until>covers_from),
 UNIQUE(method,payment_reference), CHECK(reviewer_workspace<>workspace_id),
 FOREIGN KEY(workspace_id,invoice_number,proof_id) REFERENCES billing_proofs(workspace_id,invoice_number,id),
 FOREIGN KEY(reviewer_workspace,reviewer_account) REFERENCES accounts
);
CREATE TABLE billing_events (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, workspace_id uuid NOT NULL REFERENCES workspaces,
 actor_workspace uuid NOT NULL, actor_id text NOT NULL, event text NOT NULL, target text, reason text NOT NULL,
 outcome text NOT NULL, created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
 FOREIGN KEY(actor_workspace,actor_id) REFERENCES accounts
);
CREATE INDEX billing_events_by_workspace ON billing_events(workspace_id,created_at DESC);
CREATE UNIQUE INDEX billing_duplicate_check ON billing_checks(proof_id,observed_method,observed_reference,observed_cents,observed_currency,outcome);
CREATE INDEX billing_accepted_emails ON appointment_notifications(workspace_id,first_attempt_at) WHERE channel='email' AND provider_id IS NOT NULL;
CREATE FUNCTION medbook_billing_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Financial history is immutable' USING ERRCODE='23514'; END $$;
CREATE TRIGGER keep_billing_prices BEFORE UPDATE OR DELETE ON billing_plan_versions FOR EACH ROW EXECUTE FUNCTION medbook_billing_immutable();
CREATE TRIGGER keep_billing_items BEFORE UPDATE OR DELETE ON billing_invoice_items FOR EACH ROW EXECUTE FUNCTION medbook_billing_immutable();
CREATE TRIGGER keep_invoice_requests BEFORE UPDATE OR DELETE ON billing_invoice_requests FOR EACH ROW EXECUTE FUNCTION medbook_billing_immutable();
CREATE TRIGGER keep_billing_checks BEFORE UPDATE OR DELETE ON billing_checks FOR EACH ROW EXECUTE FUNCTION medbook_billing_immutable();
CREATE TRIGGER keep_billing_receipts BEFORE UPDATE OR DELETE ON billing_receipts FOR EACH ROW EXECUTE FUNCTION medbook_billing_immutable();
CREATE TRIGGER keep_billing_events BEFORE UPDATE OR DELETE ON billing_events FOR EACH ROW EXECUTE FUNCTION medbook_billing_immutable();
CREATE FUNCTION medbook_billing_document_transition() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Financial history is immutable'; END IF;
 IF TG_TABLE_NAME='billing_invoices' THEN
   IF OLD.status='open' AND NEW.status IN ('void','paid') AND (to_jsonb(OLD)-'status')=(to_jsonb(NEW)-'status') THEN RETURN NEW; END IF;
 ELSE
   IF OLD.status='pending' AND NEW.status IN ('verified','exception') AND (to_jsonb(OLD)-'status'-'reason')=(to_jsonb(NEW)-'status'-'reason') THEN RETURN NEW; END IF;
 END IF;
 RAISE EXCEPTION 'Invalid financial history change';
END $$;
CREATE TRIGGER keep_billing_invoice BEFORE UPDATE OR DELETE ON billing_invoices FOR EACH ROW EXECUTE FUNCTION medbook_billing_document_transition();
CREATE TRIGGER keep_billing_proof BEFORE UPDATE OR DELETE ON billing_proofs FOR EACH ROW EXECUTE FUNCTION medbook_billing_document_transition();

-- Issuance and settlement each write several records in a single transaction.
-- At commit the document total and proof must agree even for another writer.
CREATE FUNCTION medbook_check_invoice_ledger() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE doc text; inv billing_invoices%ROWTYPE; rec billing_receipts%ROWTYPE;
BEGIN
 IF TG_TABLE_NAME='billing_invoices' THEN doc:=NEW.number; ELSE doc:=NEW.invoice_number; END IF;
 SELECT * INTO STRICT inv FROM billing_invoices WHERE number=doc;
 IF inv.total_cents IS DISTINCT FROM (SELECT sum(quantity::bigint*unit_cents) FROM billing_invoice_items WHERE invoice_number=doc)
 THEN RAISE EXCEPTION 'Invoice line total differs from the issued amount' USING ERRCODE='23514'; END IF;
 SELECT * INTO rec FROM billing_receipts WHERE invoice_number=doc;
 IF (inv.status='paid') IS DISTINCT FROM (rec.number IS NOT NULL) OR
   EXISTS(SELECT FROM billing_proofs p WHERE p.invoice_number=doc AND
     ((p.status='verified' AND p.id IS DISTINCT FROM rec.proof_id) OR (p.status='pending' AND inv.status<>'open')))
 THEN RAISE EXCEPTION 'Inconsistent subscription settlement' USING ERRCODE='23514'; END IF;
 IF rec.number IS NOT NULL AND (
   rec.amount_cents<>inv.total_cents OR rec.currency<>inv.currency OR
   NOT EXISTS(SELECT FROM billing_proofs p WHERE p.id=rec.proof_id AND p.status='verified'
     AND (p.method,p.payment_reference,p.amount_cents,p.currency)=(rec.method,rec.payment_reference,rec.amount_cents,rec.currency)) OR
   NOT EXISTS(SELECT FROM billing_checks k WHERE k.proof_id=rec.proof_id AND k.outcome='verified'
     AND (k.reviewer_workspace,k.reviewer_account,k.observed_method,k.observed_reference,k.observed_cents,k.observed_currency)=
       (rec.reviewer_workspace,rec.reviewer_account,rec.method,rec.payment_reference,rec.amount_cents,rec.currency)))
 THEN RAISE EXCEPTION 'Receipt requires a matching verified payment' USING ERRCODE='23514'; END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER billing_invoice_complete AFTER INSERT OR UPDATE ON billing_invoices DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION medbook_check_invoice_ledger();
CREATE CONSTRAINT TRIGGER billing_items_complete AFTER INSERT ON billing_invoice_items DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION medbook_check_invoice_ledger();
CREATE CONSTRAINT TRIGGER billing_receipt_complete AFTER INSERT ON billing_receipts DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION medbook_check_invoice_ledger();
CREATE CONSTRAINT TRIGGER billing_proof_complete AFTER INSERT OR UPDATE ON billing_proofs DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION medbook_check_invoice_ledger();
