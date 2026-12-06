-- A provider timestamp prevents retries and out-of-order receipts from
-- regressing a booking notice. No payload, addresses or provider reasons.
ALTER TABLE appointment_notifications ADD COLUMN delivery_event_at timestamptz;
