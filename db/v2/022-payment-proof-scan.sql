ALTER TABLE medbook_v2.payment_submissions
  ADD COLUMN proof_scan_status text NOT NULL DEFAULT 'quarantined'
    CHECK (proof_scan_status IN ('quarantined','clean','rejected'));
