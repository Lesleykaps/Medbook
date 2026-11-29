ALTER TABLE payments DROP CONSTRAINT payments_method_check, DROP CONSTRAINT payments_status_check;
ALTER TABLE payments
  ADD COLUMN mode text NOT NULL DEFAULT 'clinic',
  ADD COLUMN current_attempt uuid,
  ADD CONSTRAINT payment_kind_and_state CHECK (
    (method = 'clinic' AND mode = 'clinic' AND current_attempt IS NULL AND status IN ('due', 'void'))
    OR (method IN ('ecocash', 'onemoney') AND mode IN ('simulator', 'paynow-test')
        AND current_attempt IS NOT NULL AND status IN ('pending', 'paid', 'failed', 'refunded'))
  );

-- Each attempt gets its own Paynow merchant reference. Re-deliveries for an old
-- attempt can never update the current payment of a different appointment.
CREATE TABLE payment_attempts (
  id uuid PRIMARY KEY,
  workspace_id uuid NOT NULL,
  reference text NOT NULL,
  scenario text NOT NULL CHECK (scenario IN ('success', 'delayed', 'cancelled', 'insufficient')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'failed', 'refunded')),
  created_at timestamptz NOT NULL DEFAULT now(),
  dispatched_at timestamptz,
  last_checked_at timestamptz,
  poll_url text UNIQUE,
  provider_reference text UNIQUE,
  UNIQUE (workspace_id, reference, id),
  FOREIGN KEY (workspace_id, reference) REFERENCES payments
);
ALTER TABLE payments ADD CONSTRAINT current_attempt_belongs_to_payment
  FOREIGN KEY (workspace_id, reference, current_attempt)
  REFERENCES payment_attempts(workspace_id, reference, id) DEFERRABLE INITIALLY DEFERRED;
