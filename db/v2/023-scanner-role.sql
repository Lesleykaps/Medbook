DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medbook_v2_scanner') THEN
    CREATE ROLE medbook_v2_scanner NOLOGIN;
  END IF;
END $$;
ALTER TABLE medbook_v2.credential_evidence ADD COLUMN scan_attempted_at timestamptz;
ALTER TABLE medbook_v2.payment_submissions ADD COLUMN proof_scan_attempted_at timestamptz;
GRANT USAGE ON SCHEMA medbook_v2 TO medbook_v2_scanner;
GRANT SELECT(id,application_id,private_storage_key,sha256,scan_status,scan_attempted_at),UPDATE(scan_status,scan_attempted_at)
  ON medbook_v2.credential_evidence TO medbook_v2_scanner;
GRANT SELECT(id,proof_storage_key,proof_scan_status,proof_scan_attempted_at),UPDATE(proof_scan_status,proof_scan_attempted_at)
  ON medbook_v2.payment_submissions TO medbook_v2_scanner;
CREATE POLICY scanner_credentials_read ON medbook_v2.credential_evidence FOR SELECT TO medbook_v2_scanner USING (true);
CREATE POLICY scanner_credentials_update ON medbook_v2.credential_evidence FOR UPDATE TO medbook_v2_scanner
  USING (scan_status='quarantined') WITH CHECK (scan_status IN ('quarantined','clean','rejected'));
CREATE POLICY scanner_payment_proofs_read ON medbook_v2.payment_submissions FOR SELECT TO medbook_v2_scanner USING (true);
CREATE POLICY scanner_payment_proofs_update ON medbook_v2.payment_submissions FOR UPDATE TO medbook_v2_scanner
  USING (proof_scan_status='quarantined') WITH CHECK (proof_scan_status IN ('quarantined','clean','rejected'));
