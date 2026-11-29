ALTER TABLE appointments DROP CONSTRAINT appointments_status_check;
ALTER TABLE appointments
  ADD COLUMN hold_until timestamptz,
  ADD COLUMN revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  ADD COLUMN notification_email text,
  ADD COLUMN email_mode text CHECK (email_mode IN ('preview','resend')),
  ADD CHECK ((email_mode IS NULL) = (notification_email IS NULL)),
  ADD CHECK (status IN ('confirmed','cancelled','awaiting_payment','expired')),
  ADD CHECK (status NOT IN ('awaiting_payment','expired') OR hold_until IS NOT NULL);

DROP INDEX active_appointment_per_slot;
CREATE UNIQUE INDEX active_appointment_per_slot ON appointments(slot_id)
  WHERE status IN ('confirmed','awaiting_payment');
CREATE INDEX expiring_holds ON appointments(hold_until) WHERE status='awaiting_payment';
CREATE VIEW reserved_slots AS
  SELECT workspace_id, slot_id FROM appointments
  WHERE status='confirmed' OR (status='awaiting_payment' AND hold_until > now());

CREATE FUNCTION medbook_expire_holds(ws uuid DEFAULT NULL, slot bigint DEFAULT NULL)
RETURNS void LANGUAGE sql AS $$
  UPDATE appointments SET status='expired' WHERE status='awaiting_payment'
    AND hold_until <= clock_timestamp() AND (ws IS NULL OR workspace_id=ws)
    AND (slot IS NULL OR slot_id=slot);
$$;

CREATE TABLE payment_reviews (
  workspace_id uuid NOT NULL,
  reference text NOT NULL,
  attempt_id uuid PRIMARY KEY,
  reason text NOT NULL CHECK (reason IN ('late_payment','previous_attempt')),
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  reviewed_by text,
  FOREIGN KEY (workspace_id,reference,attempt_id) REFERENCES payment_attempts(workspace_id,reference,id),
  FOREIGN KEY (workspace_id,reviewed_by) REFERENCES accounts,
  CHECK ((reviewed_at IS NULL) = (reviewed_by IS NULL))
);
CREATE INDEX reviews_by_booking ON payment_reviews(workspace_id,reference);

-- Wallet settlement and booking confirmation commit together, for both Paynow
-- and the simulator. A released slot may already belong to another patient.
CREATE FUNCTION medbook_wallet_paid() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE booking appointments%ROWTYPE;
BEGIN
  SELECT * INTO STRICT booking FROM appointments
    WHERE workspace_id=NEW.workspace_id AND reference=NEW.reference FOR UPDATE;
  IF booking.status='awaiting_payment' THEN
    UPDATE appointments SET status=CASE WHEN hold_until > clock_timestamp()
      THEN 'confirmed' ELSE 'expired' END
      WHERE workspace_id=NEW.workspace_id AND reference=NEW.reference
      RETURNING * INTO booking;
  END IF;
  IF booking.status IN ('expired','cancelled') THEN
    INSERT INTO payment_reviews(workspace_id,reference,attempt_id,reason)
      VALUES (NEW.workspace_id,NEW.reference,NEW.current_attempt,'late_payment')
      ON CONFLICT (attempt_id) DO NOTHING;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER wallet_paid AFTER UPDATE OF status ON payments FOR EACH ROW
  WHEN (NEW.status='paid' AND OLD.status IS DISTINCT FROM NEW.status)
  EXECUTE FUNCTION medbook_wallet_paid();

CREATE FUNCTION medbook_settle_simulator(ws uuid, actor_role text, account text, attempt uuid)
RETURNS void LANGUAGE sql AS $$
  WITH due AS (
    SELECT t.id, CASE WHEN t.scenario IN ('cancelled','insufficient') THEN 'failed' ELSE 'paid' END AS outcome
    FROM payment_attempts t JOIN payments p ON p.current_attempt=t.id
    JOIN appointments a ON (a.workspace_id,a.reference)=(p.workspace_id,p.reference)
    JOIN schedule_slots s ON s.id=a.slot_id JOIN workspaces w ON w.id=p.workspace_id
    WHERE w.demo AND p.mode='simulator' AND (ws IS NULL OR p.workspace_id=ws) AND t.status='pending'
      AND (actor_role='admin' OR (actor_role='patient' AND a.patient_id=account)
           OR (actor_role='doctor' AND s.doctor_id=account))
      AND (attempt IS NULL OR t.id=attempt)
      AND t.created_at <= now() - CASE t.scenario WHEN 'success' THEN interval '5 seconds'
        WHEN 'insufficient' THEN interval '0 seconds' ELSE interval '30 seconds' END
    ORDER BY t.id FOR UPDATE OF a,p,t
  ), settled AS (
    UPDATE payment_attempts t SET status=d.outcome FROM due d WHERE t.id=d.id RETURNING t.id,t.status
  ) UPDATE payments p SET status=s.status FROM settled s WHERE p.current_attempt=s.id;
$$;

CREATE TABLE appointment_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL,
  reference text NOT NULL,
  revision integer NOT NULL,
  kind text NOT NULL CHECK (kind IN ('confirmation','reschedule','reminder','cancellation')),
  channel text NOT NULL CHECK (channel IN ('in_app','email')),
  visit_at timestamptz NOT NULL,
  due_at timestamptz NOT NULL,
  status text NOT NULL CHECK (status IN ('scheduled','sending','delivered','preview','accepted','suppressed','failed')),
  updated_at timestamptz NOT NULL DEFAULT now(),
  attempts integer NOT NULL DEFAULT 0,
  first_attempt_at timestamptz,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  provider_id text UNIQUE,
  FOREIGN KEY (workspace_id,reference) REFERENCES appointments,
  UNIQUE (workspace_id,reference,revision,kind,channel)
);
CREATE INDEX notification_work ON appointment_notifications(next_attempt_at,due_at)
  WHERE status IN ('scheduled','sending','accepted');

CREATE FUNCTION medbook_visit_notifications() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE event_kind text; visit_time timestamptz; stamp timestamptz := clock_timestamp();
BEGIN
  IF TG_OP='UPDATE' THEN
    IF NEW.slot_id=OLD.slot_id AND NEW.status=OLD.status THEN RETURN NEW; END IF;
    UPDATE appointment_notifications SET status='suppressed',updated_at=stamp
      WHERE workspace_id=NEW.workspace_id AND reference=NEW.reference AND status IN ('scheduled','sending');
  END IF;
  IF NEW.status='confirmed' THEN
    event_kind := CASE WHEN TG_OP='UPDATE' AND OLD.slot_id <> NEW.slot_id THEN 'reschedule' ELSE 'confirmation' END;
  ELSIF TG_OP='UPDATE' AND NEW.status='cancelled' AND OLD.status='confirmed' THEN
    event_kind := 'cancellation';
  ELSE
    RETURN NEW;
  END IF;
  SELECT starts_at INTO STRICT visit_time FROM schedule_slots WHERE id=NEW.slot_id;
  INSERT INTO appointment_notifications(workspace_id,reference,revision,kind,channel,visit_at,due_at,status,updated_at)
    SELECT NEW.workspace_id,NEW.reference,NEW.revision,event.kind,channel,visit_time,event.due,
      CASE WHEN channel='in_app' AND event.kind <> 'reminder' THEN 'delivered' ELSE 'scheduled' END,stamp
    FROM (VALUES (event_kind,stamp),('reminder',visit_time-interval '24 hours')) AS event(kind,due)
    CROSS JOIN (VALUES ('in_app'),('email')) AS channels(channel)
    WHERE (channel='in_app' OR NEW.notification_email IS NOT NULL)
      AND (event.kind <> 'reminder' OR (NEW.status='confirmed' AND event.due > stamp))
    ON CONFLICT (workspace_id,reference,revision,kind,channel) DO NOTHING;
  RETURN NEW;
END $$;
CREATE TRIGGER visit_notifications AFTER INSERT OR UPDATE OF status,slot_id ON appointments
  FOR EACH ROW EXECUTE FUNCTION medbook_visit_notifications();

-- Existing confirmed appointments keep their original status. Only future
-- reminders are scheduled for them. No historic confirmations are replayed.
INSERT INTO appointment_notifications(workspace_id,reference,revision,kind,channel,visit_at,due_at,status)
  SELECT a.workspace_id,a.reference,a.revision,'reminder','in_app',s.starts_at,s.starts_at-interval '24 hours','scheduled'
  FROM appointments a JOIN schedule_slots s ON s.id=a.slot_id
  WHERE a.status='confirmed' AND s.starts_at > now()+interval '24 hours';
