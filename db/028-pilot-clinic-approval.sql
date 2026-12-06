-- Private operational sign-off. No patients, appointment records or clinical fields.
CREATE TABLE pilot_clinic_approvals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces,
  clinic_id text NOT NULL,
  doctor_id text NOT NULL,
  visit_type_id text NOT NULL,
  submitted_by text NOT NULL,
  submitted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  proposal jsonb NOT NULL,
  offering_snapshot jsonb NOT NULL,
  status text NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted','approved','declined','revoked')),
  reviewed_by uuid REFERENCES platform_operators,
  reviewed_at timestamptz,
  revoked_by uuid REFERENCES platform_operators,
  revoked_at timestamptz,
  FOREIGN KEY (workspace_id,clinic_id) REFERENCES clinics,
  FOREIGN KEY (workspace_id,visit_type_id,doctor_id) REFERENCES visit_types(workspace_id,id,doctor_id),
  FOREIGN KEY (workspace_id,submitted_by) REFERENCES accounts,
  CHECK ((status='submitted')=(reviewed_at IS NULL) AND (reviewed_at IS NULL)=(reviewed_by IS NULL)),
  CHECK ((status='revoked')=(revoked_at IS NOT NULL) AND (revoked_at IS NULL)=(revoked_by IS NULL))
);
CREATE UNIQUE INDEX pilot_one_open_scope ON pilot_clinic_approvals(workspace_id) WHERE status IN ('submitted','approved');
ALTER TABLE pilot_clinic_approvals ENABLE ROW LEVEL SECURITY;
CREATE POLICY pilot_signoff_service ON pilot_clinic_approvals TO medbook_service USING (true) WITH CHECK (true);
REVOKE ALL ON pilot_clinic_approvals FROM PUBLIC,medbook_clinic,medbook_worker;
GRANT SELECT,INSERT,UPDATE(status,reviewed_by,reviewed_at,revoked_by,revoked_at) ON pilot_clinic_approvals TO medbook_service;

-- Snapshot only the public terms, policy and credential revisions tied to this exact scope.
CREATE FUNCTION medbook_pilot_snapshot(ws uuid, branch text, doctor text, service text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT jsonb_build_object('clinic',p.clinic,'city',p.city,'doctor',p.display->>'doctor',
    'service',p.display->>'visit','feeCents',p.display->'fee_cents','currency',p.display->>'currency',
    'minutes',p.display->'minutes','bookingMode',COALESCE(k.booking_mode,'instant'),
    'requestHours',c.request_hours,'facilityRevision',cp.approved_at,'providerRevision',pp.approved_at)
  FROM public.published_directory_offerings p
  JOIN public.clinic_publications cp ON (cp.workspace_id,cp.slug)=(p.workspace_id,p.clinic_key)
  JOIN public.provider_publications pp ON (pp.workspace_id,pp.doctor_id)=(p.workspace_id,p.doctor_id)
  JOIN public.clinics c ON (c.workspace_id,c.id)=(cp.workspace_id,cp.clinic_id)
  LEFT JOIN public.doctor_calendars k ON (k.workspace_id,k.doctor_id)=(p.workspace_id,p.doctor_id)
  WHERE (p.workspace_id,cp.clinic_id,p.doctor_id,p.visit_type_id)=(ws,branch,doctor,service)
    AND NOT p.review_fixture AND public.medbook_credential_eligible(ws,branch,doctor)
    AND EXISTS (SELECT FROM public.platform_verification_cases cv WHERE cv.workspace_id=ws AND cv.clinic_id=branch
      AND cv.kind='facility' AND cv.state='approved' AND NOT cv.safety_hold AND cv.expires_at>statement_timestamp())
    AND EXISTS (SELECT FROM public.platform_verification_cases cv WHERE cv.workspace_id=ws AND cv.clinic_id=branch AND cv.doctor_id=doctor
      AND cv.kind='provider' AND cv.state='approved' AND NOT cv.safety_hold AND cv.expires_at>statement_timestamp())
$$;
REVOKE ALL ON FUNCTION medbook_pilot_snapshot(uuid,text,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medbook_pilot_snapshot(uuid,text,text,text) TO medbook_service;

-- The public gate returns only true/false. Owner transfer, suspension, expiry,
-- withdrawal, or a change to approved public terms closes it.
CREATE FUNCTION medbook_pilot_open(ws uuid, branch text, doctor text, service text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (
    SELECT FROM public.pilot_clinic_approvals p
    JOIN public.practice_owners own ON (own.workspace_id,own.account_id)=(p.workspace_id,p.submitted_by)
    JOIN public.accounts a ON (a.workspace_id,a.id)=(own.workspace_id,own.account_id)
    WHERE (p.workspace_id,p.clinic_id,p.doctor_id,p.visit_type_id)=(ws,branch,doctor,service)
      AND p.status='approved' AND a.role='admin' AND a.disabled_at IS NULL
      AND p.offering_snapshot=public.medbook_pilot_snapshot(ws,branch,doctor,service)
  )
$$;
REVOKE ALL ON FUNCTION medbook_pilot_open(uuid,text,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medbook_pilot_open(uuid,text,text,text) TO medbook_service;

-- Final write gate for the restricted clinic login. Private clinic bookings
-- and locally isolated review fixtures retain their existing behaviour.
CREATE FUNCTION medbook_pilot_patient_can_book(ws uuid, patient text, branch text, doctor text, service text, test_fixture boolean) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE fixture boolean;
BEGIN
  IF NOT EXISTS (SELECT FROM public.medbook_session_actor() a
    WHERE (a.workspace,a.account,a.role)=(ws,patient,'patient')) AND
    NOT (session_user=current_user) THEN
    RETURN false;
  END IF;
  SELECT review_fixture INTO fixture FROM public.patient_clinic_memberships
    WHERE (workspace_id,account_id)=(ws,patient);
  IF NOT FOUND AND NOT EXISTS (SELECT FROM public.clinic_publications WHERE workspace_id=ws AND clinic_id=branch AND NOT review_fixture) THEN RETURN true; END IF;
  IF fixture AND test_fixture THEN RETURN true; END IF;
  IF fixture THEN RETURN false; END IF;
  -- Serialize approval/revocation against the final booking decision.
  PERFORM pg_advisory_xact_lock(hashtextextended('medbook-pilot:' || ws::text,0));
  RETURN public.medbook_pilot_open(ws,branch,doctor,service);
END;
$$;
REVOKE ALL ON FUNCTION medbook_pilot_patient_can_book(uuid,text,text,text,text,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medbook_pilot_patient_can_book(uuid,text,text,text,text,boolean) TO medbook_clinic;
