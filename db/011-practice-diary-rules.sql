CREATE OR REPLACE FUNCTION medbook_practitioner_identity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 NEW.practitioner_id:=COALESCE(NEW.practitioner_id,NEW.id);
 IF TG_OP='UPDATE' AND (OLD.practitioner_id,OLD.clinic_id) IS DISTINCT FROM (NEW.practitioner_id,NEW.clinic_id) THEN
  RAISE EXCEPTION 'Create a branch offering to change its assigned practitioner or facility'; END IF;
 IF NOT EXISTS(SELECT FROM accounts WHERE workspace_id=NEW.workspace_id AND id=NEW.practitioner_id AND role='doctor') OR
 (NEW.practitioner_id<>NEW.id AND NOT EXISTS(SELECT FROM doctors d WHERE d.workspace_id=NEW.workspace_id AND d.id=NEW.practitioner_id AND d.practitioner_id=d.id)) THEN
  RAISE EXCEPTION 'Select the named practitioner for this offering' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
ALTER TABLE ownership_transfers ADD COLUMN offer_id uuid NOT NULL DEFAULT gen_random_uuid();
ALTER TABLE ownership_transfers ADD UNIQUE(offer_id);

-- A move retains its original length and recovery/travel buffer. Check its full
-- interval against the current opening period and other branches' commitments.
CREATE FUNCTION medbook_move_option(ws uuid,ref text,destination bigint) RETURNS boolean STABLE LANGUAGE sql AS $$
 SELECT EXISTS(SELECT FROM appointments ap JOIN practitioner_reservations r ON (r.workspace_id,r.reference)=(ap.workspace_id,ap.reference)
 JOIN schedule_slots src ON src.id=ap.slot_id JOIN schedule_slots s ON (s.workspace_id,s.doctor_id,s.visit_type_id)=(src.workspace_id,src.doctor_id,src.visit_type_id)
 JOIN practice_slot_options o ON o.id=s.id
 CROSS JOIN LATERAL (SELECT (s.starts_at AT TIME ZONE 'Africa/Harare')::date AS day,
   extract(hour FROM s.starts_at AT TIME ZONE 'Africa/Harare')::int*60+extract(minute FROM s.starts_at AT TIME ZONE 'Africa/Harare')::int AS minute) t
 WHERE ap.workspace_id=ws AND ap.reference=ref AND ap.status='confirmed' AND s.id=destination AND ap.slot_id<>destination AND o.offered
 AND EXISTS(SELECT FROM (
 SELECT start_minute,end_minute FROM exceptional_hours x WHERE x.workspace_id=ws AND x.doctor_id=s.doctor_id AND x.day=t.day
 UNION ALL SELECT start_minute,end_minute FROM weekly_hours h WHERE h.workspace_id=ws AND h.doctor_id=s.doctor_id AND h.weekday=extract(isodow FROM t.day)
 AND NOT EXISTS(SELECT FROM exceptional_hours x WHERE x.workspace_id=ws AND x.doctor_id=s.doctor_id AND x.day=t.day)) hours
 WHERE t.minute>=hours.start_minute AND t.minute+r.minutes<=hours.end_minute)
 AND NOT EXISTS(SELECT FROM practitioner_reservations other WHERE other.workspace_id=ws AND other.practitioner_id=r.practitioner_id AND other.reference<>ref
 AND (other.hold_until IS NULL OR other.hold_until>now()) AND other.occupied && tstzrange(s.starts_at,s.starts_at+make_interval(mins=>r.minutes+r.buffer_minutes),'[)'))
 AND NOT EXISTS(SELECT FROM schedule_slots held WHERE held.workspace_id=ws AND held.doctor_id=s.doctor_id AND held.published AND held.blocked AND
 held.starts_at>=s.starts_at AND held.starts_at<s.starts_at+make_interval(mins=>r.minutes)))
$$;

-- Eligibility is independent of a manual block, so a doctor can only reopen
-- an eligible slot that they actually blocked.
CREATE OR REPLACE VIEW practice_slot_options AS
 SELECT s.id,s.workspace_id,s.doctor_id,s.visit_type_id,s.starts_at,d.practitioner_id,
 (w.eligible AND NOT s.blocked) AS offered,
 NOT EXISTS(SELECT FROM practitioner_reservations r WHERE r.workspace_id=s.workspace_id AND r.practitioner_id=d.practitioner_id
 AND (r.hold_until IS NULL OR r.hold_until>now()) AND r.occupied && tstzrange(s.starts_at,s.starts_at+make_interval(mins=>v.minutes+COALESCE(c.buffer_minutes,0)),'[)')) AS free,
 w.eligible
 FROM schedule_slots s JOIN doctors d ON (d.workspace_id,d.id)=(s.workspace_id,s.doctor_id)
 JOIN accounts a ON (a.workspace_id,a.id)=(d.workspace_id,d.practitioner_id)
 JOIN visit_types v ON (v.workspace_id,v.id)=(s.workspace_id,s.visit_type_id)
 LEFT JOIN doctor_calendars c ON (c.workspace_id,c.doctor_id)=(s.workspace_id,s.doctor_id)
 CROSS JOIN LATERAL(SELECT s.published AND a.disabled_at IS NULL AND s.starts_at>now()+make_interval(mins=>COALESCE(c.lead_minutes,0))
 AND (s.starts_at AT TIME ZONE 'Africa/Harare')::date <= (now() AT TIME ZONE 'Africa/Harare')::date+COALESCE(c.horizon_days,28) AS eligible) w;

-- Public approvals follow the active named person at each branch.
CREATE OR REPLACE VIEW directory_publication_facts AS
SELECT p.workspace_id, d.clinic_id, p.doctor_id, p.slug AS private_slug, p.visit_type_id,
  jsonb_build_object(
    'doctor', a.name, 'speciality', d.speciality, 'discipline', p.discipline,
    'biography', p.biography, 'qualifications', p.qualifications, 'languages', p.languages,
    'portrait', p.portrait, 'visit', v.name, 'minutes', v.minutes,
    'fee_cents', v.fee_cents, 'currency', v.currency, 'offering', v.id
  ) AS fields
FROM doctor_profiles p
JOIN doctors d ON (d.workspace_id,d.id)=(p.workspace_id,p.doctor_id)
JOIN accounts a ON (a.workspace_id,a.id)=(d.workspace_id,d.practitioner_id) AND a.disabled_at IS NULL
JOIN visit_types v ON (v.workspace_id,v.doctor_id,v.id)=(p.workspace_id,p.doctor_id,p.visit_type_id);

CREATE OR REPLACE VIEW published_directory_offerings AS
SELECT f.workspace_id, f.private_slug, f.visit_type_id, f.doctor_id,
  cp.slug AS clinic_key, pp.slug, cp.approved_name AS clinic, cp.approved_city AS city,
  cp.review_fixture, pp.approved_fields - 'offering' AS display
FROM clinic_publications cp
JOIN workspaces w ON w.id=cp.workspace_id AND NOT w.demo
JOIN clinics c ON (c.workspace_id,c.id)=(cp.workspace_id,cp.clinic_id)
  AND (c.name,c.city)=(cp.approved_name,cp.approved_city)
JOIN provider_publications pp ON (pp.workspace_id,pp.clinic_id)=(cp.workspace_id,cp.clinic_id)
JOIN directory_publication_facts f ON (f.workspace_id,f.clinic_id,f.doctor_id)=(pp.workspace_id,pp.clinic_id,pp.doctor_id)
  AND f.fields=pp.approved_fields
WHERE cp.approved_at<=now() AND now()<cp.expires_at AND cp.withdrawn_at IS NULL
  AND pp.approved_at<=now() AND now()<pp.expires_at AND pp.withdrawn_at IS NULL;
CREATE FUNCTION medbook_preserve_appointment_service() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF NEW.slot_id<>OLD.slot_id AND NOT EXISTS(SELECT FROM schedule_slots a JOIN schedule_slots b ON (a.workspace_id,a.doctor_id,a.visit_type_id)=(b.workspace_id,b.doctor_id,b.visit_type_id) WHERE a.id=OLD.slot_id AND b.id=NEW.slot_id) THEN
 RAISE EXCEPTION 'A move must retain the original branch and service' USING ERRCODE='23514'; END IF;
 RETURN NEW; END $$;
CREATE TRIGGER preserve_appointment_service BEFORE UPDATE OF slot_id ON appointments FOR EACH ROW EXECUTE FUNCTION medbook_preserve_appointment_service();
