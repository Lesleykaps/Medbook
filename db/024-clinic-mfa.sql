ALTER TABLE sessions ADD COLUMN issued_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  ADD COLUMN mfa_verified_at timestamptz;
-- Existing sessions cannot act as freshly password-authenticated sessions after upgrade.
UPDATE sessions SET issued_at=least(issued_at,expires_at-interval '14 days');
CREATE TABLE clinic_mfa_policies(workspace_id uuid PRIMARY KEY REFERENCES workspaces, required_at timestamptz NOT NULL DEFAULT clock_timestamp(),set_by text NOT NULL,
  FOREIGN KEY(workspace_id,set_by) REFERENCES accounts);
CREATE TABLE clinic_mfa_factors(
  workspace_id uuid NOT NULL,account_id text NOT NULL,encrypted text NOT NULL,enrolled_at timestamptz,draft_session text,
  last_step bigint NOT NULL DEFAULT -1,recovery text[] NOT NULL DEFAULT '{}',failed integer NOT NULL DEFAULT 0,window_start timestamptz,
  PRIMARY KEY(workspace_id,account_id),FOREIGN KEY(workspace_id,account_id) REFERENCES accounts
);
ALTER TABLE clinic_mfa_factors ENABLE ROW LEVEL SECURITY;
ALTER TABLE clinic_mfa_policies ENABLE ROW LEVEL SECURITY;
CREATE POLICY service_factors ON clinic_mfa_factors TO medbook_service USING(true);
CREATE POLICY service_mfa_policy ON clinic_mfa_policies TO medbook_service USING(true);
GRANT SELECT,INSERT,UPDATE ON clinic_mfa_factors,clinic_mfa_policies TO medbook_service;

CREATE OR REPLACE FUNCTION medbook_session_actor() RETURNS TABLE(workspace uuid,account text,role text,name text,demo boolean)
LANGUAGE plpgsql STABLE ROWS 1 SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
  RETURN QUERY SELECT s.workspace_id,a.id,a.role,a.name,w.demo
  FROM public.sessions s JOIN public.accounts a ON (a.workspace_id,a.id)=(s.workspace_id,s.account_id)
  JOIN public.workspaces w ON w.id=s.workspace_id
  LEFT JOIN public.patient_clinic_memberships m ON (m.workspace_id,m.account_id)=(s.workspace_id,s.account_id)
  LEFT JOIN public.accounts home ON (home.workspace_id,home.id)=(m.login_workspace,m.login_account)
  WHERE s.token_hash=encode(sha256(convert_to(current_setting('medbook.session_token',true),'UTF8')),'hex')
    AND s.expires_at>statement_timestamp() AND a.disabled_at IS NULL
    AND (m.account_id IS NULL OR (a.role='patient' AND home.role='patient' AND home.disabled_at IS NULL))
    AND (w.demo OR a.role='patient' OR s.mfa_verified_at IS NOT NULL OR (
      NOT EXISTS (SELECT FROM public.clinic_mfa_factors f WHERE (f.workspace_id,f.account_id)=(s.workspace_id,s.account_id) AND f.enrolled_at IS NOT NULL)
      AND (a.role<>'admin' OR NOT EXISTS(SELECT FROM public.clinic_mfa_policies p WHERE p.workspace_id=s.workspace_id))));
END $$;
