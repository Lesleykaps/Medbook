ALTER TABLE medbook_v2.payment_submissions
  ADD COLUMN proof_storage_key text,
  ADD COLUMN proof_filename text,
  ADD COLUMN proof_mime_type text,
  ADD COLUMN proof_size_bytes integer CHECK(proof_size_bytes BETWEEN 10 AND 2000000);
