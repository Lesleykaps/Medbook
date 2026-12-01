-- Cash is recorded by the collecting practice. Subscription money and mobile test attempts have separate ledgers.
ALTER TABLE payments DROP CONSTRAINT payment_kind_and_state, ADD CONSTRAINT payment_kind_and_state CHECK (
  (method='clinic' AND mode='clinic' AND current_attempt IS NULL AND status IN ('not_due','due','void','paid','refunded'))
  OR (method IN ('ecocash','onemoney') AND mode IN ('simulator','paynow-test')
    AND current_attempt IS NOT NULL AND status IN ('pending','paid','failed','refunded'))
);
CREATE TABLE consultation_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),workspace_id uuid NOT NULL,reference text NOT NULL,actor_id text NOT NULL,
  operation_key uuid NOT NULL,kind text NOT NULL CHECK(kind IN ('collection','refund')),cents integer NOT NULL CHECK(cents>0),
  currency text NOT NULL,reason text NOT NULL CHECK(reason IN ('at_practice','returned_payment','entry_correction')),
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(), UNIQUE(workspace_id,actor_id,operation_key),
  FOREIGN KEY(workspace_id,reference) REFERENCES appointments, FOREIGN KEY(workspace_id,actor_id) REFERENCES accounts
);
CREATE INDEX consultation_entries_for_visit ON consultation_entries(workspace_id,reference,recorded_at);
ALTER TABLE consultation_entries ENABLE ROW LEVEL SECURITY;
CREATE POLICY consultation_entry_read ON consultation_entries FOR SELECT TO medbook_clinic USING(
  workspace_id=(SELECT workspace FROM medbook_session_actor()) AND EXISTS (
    SELECT FROM appointments a JOIN schedule_slots s ON s.id=a.slot_id JOIN doctors d ON (d.workspace_id,d.id)=(s.workspace_id,s.doctor_id)
    CROSS JOIN medbook_session_actor() who WHERE a.workspace_id=consultation_entries.workspace_id AND a.reference=consultation_entries.reference AND (
    who.role='admin' OR (who.role='patient' AND a.patient_id=who.account) OR (who.role='receptionist' AND EXISTS (
      SELECT FROM reception_scope r WHERE (r.workspace_id,r.clinic_id,r.account_id)=(d.workspace_id,d.clinic_id,who.account))))));
CREATE POLICY service_entry_read ON consultation_entries FOR SELECT TO medbook_service USING (true);
GRANT SELECT ON consultation_entries TO medbook_clinic,medbook_service;
CREATE TRIGGER consultation_entry_immutable BEFORE UPDATE OR DELETE ON consultation_entries FOR EACH ROW EXECUTE FUNCTION medbook_keep_audit();

CREATE FUNCTION medbook_record_consultation_entry(ref text, op uuid, entry_kind text, amount integer, why text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE who record; charge record; prior public.consultation_entries%ROWTYPE; balance bigint; receipt uuid;
BEGIN
  SELECT * INTO who FROM public.medbook_session_actor();
  IF who.role IS NULL OR who.role NOT IN ('admin','receptionist') THEN RAISE insufficient_privilege; END IF;
  SELECT p.amount_cents,p.currency,p.method,a.status,d.clinic_id INTO charge
    FROM public.appointments a JOIN public.payments p USING(workspace_id,reference)
    JOIN public.schedule_slots s ON s.id=a.slot_id JOIN public.doctors d ON (d.workspace_id,d.id)=(s.workspace_id,s.doctor_id)
    WHERE a.workspace_id=who.workspace AND a.reference=ref AND (who.role='admin' OR EXISTS (
      SELECT FROM public.reception_scope r WHERE (r.workspace_id,r.clinic_id,r.account_id)=(who.workspace,d.clinic_id,who.account)))
    FOR UPDATE OF a,p;
  IF NOT FOUND OR charge.method<>'clinic' THEN RAISE EXCEPTION 'Payment is unavailable' USING ERRCODE='P0001'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(who.workspace::text||'/'||who.account||'/'||op::text,0));
  SELECT e.* INTO prior FROM public.consultation_entries e WHERE (e.workspace_id,e.actor_id,e.operation_key)=(who.workspace,who.account,op);
  IF FOUND THEN
    IF (prior.reference,prior.kind,prior.cents,prior.reason) IS DISTINCT FROM (ref,entry_kind,amount,why) THEN
      RAISE EXCEPTION 'This receipt request has different details' USING ERRCODE='P0001';
    END IF;
    RETURN prior.id;
  END IF;
  SELECT COALESCE(sum(CASE kind WHEN 'collection' THEN cents ELSE -cents END),0) INTO balance
    FROM public.consultation_entries WHERE workspace_id=who.workspace AND reference=ref;
  IF op IS NULL OR amount IS NULL OR amount<=0 OR entry_kind IS NULL OR entry_kind NOT IN ('collection','refund')
    OR why IS NULL OR (entry_kind='collection' AND (why<>'at_practice' OR charge.status NOT IN ('confirmed','checked_in','completed','no_show') OR amount>charge.amount_cents-balance))
    OR (entry_kind='refund' AND (why NOT IN ('returned_payment','entry_correction') OR amount>balance)) THEN
    RAISE EXCEPTION 'Check the amount, appointment status and reason' USING ERRCODE='P0001';
  END IF;
  INSERT INTO public.consultation_entries(workspace_id,reference,actor_id,operation_key,kind,cents,currency,reason)
    VALUES(who.workspace,ref,who.account,op,entry_kind,amount,charge.currency,why) RETURNING id INTO receipt;
  balance := balance + CASE WHEN entry_kind='collection' THEN amount ELSE -amount END;
  UPDATE public.payments SET status=CASE WHEN balance=charge.amount_cents THEN 'paid'
    WHEN charge.status IN ('cancelled','declined','expired','request_expired') AND balance=0 THEN 'refunded'
    WHEN charge.status IN ('cancelled','declined','expired','request_expired') THEN 'void' ELSE 'due' END
    WHERE workspace_id=who.workspace AND reference=ref;
  INSERT INTO public.practice_audit(workspace_id,actor_id,event,target,clinic_id,reason) VALUES(who.workspace,who.account,'consultation.'||entry_kind,ref,charge.clinic_id,why);
  RETURN receipt;
END $$;
REVOKE ALL ON FUNCTION medbook_record_consultation_entry(text,uuid,text,integer,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medbook_record_consultation_entry(text,uuid,text,integer,text) TO medbook_clinic;
