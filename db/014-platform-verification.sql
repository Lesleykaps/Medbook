-- Private professional evidence is held in the database as an authenticated encrypted envelope.
-- Public readers receive only the existing allowlisted directory projection.
CREATE TABLE platform_verification_cases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces,
  kind text NOT NULL CHECK (kind IN ('facility','provider')),
  clinic_id text NOT NULL,
  doctor_id text,
  state text NOT NULL DEFAULT 'draft' CHECK (state IN ('draft','submitted','under_review','needs_information','approved','rejected','suspended')),
  version integer NOT NULL DEFAULT 1 CHECK (version>0),
  regulator text NOT NULL CHECK (length(regulator)<=120),
  registration text NOT NULL CHECK (length(registration)<=64),
  scope text NOT NULL CHECK (length(scope)<=240),
  submitted_facts jsonb NOT NULL,
  submitted_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  assigned_id uuid REFERENCES platform_operators(id),
  registry_reference text,
  checked_on date,
  expires_at timestamptz,
  public_reason text,
  current_evidence uuid,
  draft_fields jsonb CHECK (draft_fields IS NULL OR jsonb_typeof(draft_fields)='object'),
  draft_evidence uuid,
  ever_approved boolean NOT NULL DEFAULT false,
  safety_hold boolean NOT NULL DEFAULT false,
  fixture boolean NOT NULL DEFAULT false,
  FOREIGN KEY(workspace_id,clinic_id) REFERENCES clinics(workspace_id,id),
  FOREIGN KEY(workspace_id,doctor_id) REFERENCES doctor_profiles(workspace_id,doctor_id),
  CHECK ((kind='facility')=(doctor_id IS NULL)),
  CHECK (state<>'approved' OR (ever_approved AND checked_on IS NOT NULL AND expires_at IS NOT NULL AND registry_reference IS NOT NULL)),
  UNIQUE (workspace_id,id),
  UNIQUE NULLS NOT DISTINCT (workspace_id,clinic_id,doctor_id)
);
CREATE UNIQUE INDEX credential_offering_facility ON doctors(workspace_id,id,clinic_id);
ALTER TABLE platform_verification_cases ADD FOREIGN KEY(workspace_id,doctor_id,clinic_id) REFERENCES doctors(workspace_id,id,clinic_id);
CREATE INDEX platform_verification_queue ON platform_verification_cases(workspace_id,state,submitted_at,id);
CREATE INDEX platform_verification_expiry ON platform_verification_cases(workspace_id,expires_at) WHERE state='approved';
CREATE TABLE platform_evidence (
  id uuid PRIMARY KEY,
  case_id uuid NOT NULL REFERENCES platform_verification_cases,
  name text NOT NULL,
  encrypted bytea NOT NULL,
  digest text NOT NULL CHECK(length(digest)=64),
  bytes_count integer NOT NULL CHECK(bytes_count BETWEEN 1 AND 32768),
  status text NOT NULL CHECK(status IN ('quarantined','clean','rejected')),
  scanner text NOT NULL,
  submitted_at timestamptz,
  added_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE(case_id,id)
);
ALTER TABLE platform_verification_cases ADD FOREIGN KEY(id,current_evidence) REFERENCES platform_evidence(case_id,id);
ALTER TABLE platform_verification_cases ADD FOREIGN KEY(id,draft_evidence) REFERENCES platform_evidence(case_id,id);
CREATE TABLE platform_evidence_tickets (
  digest text PRIMARY KEY,
  evidence_id uuid NOT NULL REFERENCES platform_evidence,
  operator_id uuid NOT NULL REFERENCES platform_operators,
  session_id uuid NOT NULL,
  valid_until timestamptz NOT NULL,
  used_at timestamptz
);
CREATE INDEX platform_evidence_ticket_retention ON platform_evidence_tickets(valid_until);
CREATE TABLE platform_verification_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL,
  case_id uuid NOT NULL,
  action text NOT NULL,
  reason text NOT NULL,
  operator_id uuid REFERENCES platform_operators,
  applicant_id text,
  audit_id uuid REFERENCES platform_audit_events(id),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY(workspace_id,case_id) REFERENCES platform_verification_cases(workspace_id,id),
  FOREIGN KEY(workspace_id,applicant_id) REFERENCES accounts(workspace_id,id),
  CHECK ((operator_id IS NULL)<>(applicant_id IS NULL))
);
CREATE INDEX platform_verify_history_case ON platform_verification_history(case_id,created_at);
CREATE FUNCTION medbook_verification_history_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Verification history is append-only'; END $$;
CREATE TRIGGER immutable_platform_verification_history BEFORE UPDATE OR DELETE ON platform_verification_history
FOR EACH ROW EXECUTE FUNCTION medbook_verification_history_immutable();
CREATE TRIGGER immutable_platform_verification_history_truncate BEFORE TRUNCATE ON platform_verification_history
FOR EACH STATEMENT EXECUTE FUNCTION medbook_verification_history_immutable();

-- Keep the pre-existing dual-approval and snapshot checks as the source of public display fields.
ALTER VIEW published_directory_offerings RENAME TO directory_snapshot_offerings;

-- A professional suspension/expiry follows the named person across offerings in this
-- organization. Historic private clinics retain their existing operation until governed.
CREATE FUNCTION medbook_credential_eligible(ws uuid,loc text,offering text) RETURNS boolean STABLE LANGUAGE sql AS $$
  SELECT NOT EXISTS (
    SELECT FROM platform_verification_cases v
    JOIN doctors held ON (held.workspace_id,held.id)=(v.workspace_id,v.doctor_id)
    JOIN doctors dest ON (dest.workspace_id,dest.practitioner_id)=(held.workspace_id,held.practitioner_id)
    WHERE v.workspace_id=ws AND dest.id=offering AND v.ever_approved
      AND (v.safety_hold OR v.state IN ('suspended','rejected') OR (v.expires_at IS NOT NULL AND v.expires_at<=statement_timestamp()))
  ) AND (
    NOT EXISTS (SELECT FROM platform_verification_cases v WHERE v.workspace_id=ws AND v.clinic_id=loc AND v.submitted_at IS NOT NULL
                AND (v.doctor_id IS NULL OR v.doctor_id=offering))
    OR (
      NOT EXISTS (SELECT FROM platform_verification_cases v WHERE v.workspace_id=ws AND v.clinic_id=loc AND v.submitted_at IS NOT NULL
                  AND (v.doctor_id IS NULL OR v.doctor_id=offering)
                  AND (v.state<>'approved' OR v.expires_at<=statement_timestamp()))
      AND EXISTS(SELECT FROM directory_snapshot_offerings p WHERE p.workspace_id=ws AND p.doctor_id=offering)
    )
  )
$$;
CREATE VIEW published_directory_offerings AS
SELECT p.* FROM directory_snapshot_offerings p
JOIN doctors d ON (d.workspace_id,d.id)=(p.workspace_id,p.doctor_id)
WHERE medbook_credential_eligible(p.workspace_id,d.clinic_id,p.doctor_id);

CREATE OR REPLACE VIEW practice_slot_options AS
SELECT s.id,s.workspace_id,s.doctor_id,s.visit_type_id,s.starts_at,d.practitioner_id,
       (w.eligible AND NOT s.blocked) AS offered,
       NOT EXISTS(SELECT FROM practitioner_reservations r WHERE r.workspace_id=s.workspace_id
        AND r.practitioner_id=d.practitioner_id AND (r.hold_until IS NULL OR r.hold_until>now())
        AND r.occupied && tstzrange(s.starts_at,s.starts_at+make_interval(mins=>v.minutes+COALESCE(c.buffer_minutes,0)),'[)')) AS free,
       w.eligible
FROM schedule_slots s JOIN doctors d ON (d.workspace_id,d.id)=(s.workspace_id,s.doctor_id)
JOIN accounts a ON (a.workspace_id,a.id)=(d.workspace_id,d.practitioner_id)
JOIN visit_types v ON (v.workspace_id,v.id)=(s.workspace_id,s.visit_type_id)
LEFT JOIN doctor_calendars c ON (c.workspace_id,c.doctor_id)=(s.workspace_id,s.doctor_id)
CROSS JOIN LATERAL (SELECT s.published AND a.disabled_at IS NULL
  AND s.starts_at>now()+make_interval(mins=>COALESCE(c.lead_minutes,0))
  AND (s.starts_at AT TIME ZONE 'Africa/Harare')::date <= (now() AT TIME ZONE 'Africa/Harare')::date+COALESCE(c.horizon_days,28)
  AND medbook_credential_eligible(s.workspace_id,d.clinic_id,s.doctor_id) AS eligible) w;

-- A slot that was on screen before a suspension must be checked again at the write.
-- Shared locks let bookings proceed together. Reviews take the same workspace lock exclusively.
CREATE FUNCTION medbook_guard_credential_booking() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE offering record;
BEGIN
  IF TG_OP='UPDATE' AND OLD.slot_id=NEW.slot_id THEN RETURN NEW; END IF;
  PERFORM pg_advisory_xact_lock_shared(hashtextextended('medbook:credential:'||NEW.workspace_id::text,0));
  SELECT d.clinic_id,d.id INTO STRICT offering FROM schedule_slots s JOIN doctors d
    ON (d.workspace_id,d.id)=(s.workspace_id,s.doctor_id) WHERE s.id=NEW.slot_id AND s.workspace_id=NEW.workspace_id;
  IF NOT medbook_credential_eligible(NEW.workspace_id,offering.clinic_id,offering.id) THEN
    RAISE EXCEPTION 'Booking is paused for this service' USING ERRCODE='23P01';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER guard_credential_booking BEFORE INSERT OR UPDATE OF slot_id ON appointments
FOR EACH ROW EXECUTE FUNCTION medbook_guard_credential_booking();

CREATE VIEW platform_case_register AS
SELECT v.id,v.workspace_id,v.kind,v.clinic_id,v.doctor_id,COALESCE(a.name,c.name) label,c.name facility,
  CASE WHEN v.state='approved' AND v.expires_at<=statement_timestamp() THEN 'expired' ELSE v.state END status,
  v.version,v.regulator,v.registration,v.scope,v.registry_reference,v.checked_on::text checked_on,v.expires_at,
  v.submitted_at,v.updated_at,o.name assigned_name,v.assigned_id,v.public_reason,
  (SELECT count(*)::int FROM appointments ap JOIN schedule_slots sl ON sl.id=ap.slot_id
   JOIN doctors linked ON (linked.workspace_id,linked.id)=(sl.workspace_id,sl.doctor_id)
   WHERE ap.workspace_id=v.workspace_id AND ap.status IN ('confirmed','awaiting_payment','checked_in') AND sl.starts_at>=statement_timestamp()
      AND (ap.status<>'awaiting_payment' OR ap.hold_until>statement_timestamp())
      AND ((v.kind='facility' AND linked.clinic_id=v.clinic_id) OR (v.kind='provider' AND linked.practitioner_id=d.practitioner_id))) affected_count,
  cp.slug clinic_slug,pp.slug provider_slug
FROM platform_verification_cases v JOIN clinics c ON (c.workspace_id,c.id)=(v.workspace_id,v.clinic_id)
LEFT JOIN doctors d ON (d.workspace_id,d.id)=(v.workspace_id,v.doctor_id)
LEFT JOIN accounts a ON (a.workspace_id,a.id)=(d.workspace_id,d.practitioner_id)
LEFT JOIN platform_operators o ON o.id=v.assigned_id
LEFT JOIN clinic_publications cp ON (cp.workspace_id,cp.clinic_id)=(v.workspace_id,v.clinic_id)
LEFT JOIN provider_publications pp ON (pp.workspace_id,pp.doctor_id)=(v.workspace_id,v.doctor_id);
