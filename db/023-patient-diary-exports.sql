ALTER TABLE patient_data_requests ADD CONSTRAINT data_request_owner UNIQUE(workspace_id,account_id,id);
CREATE TABLE patient_diary_exports(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),workspace_id uuid NOT NULL,account_id text NOT NULL,request_id uuid NOT NULL,
  exported_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  FOREIGN KEY(workspace_id,account_id,request_id) REFERENCES patient_data_requests(workspace_id,account_id,id)
);
ALTER TABLE patient_diary_exports ENABLE ROW LEVEL SECURITY;
CREATE POLICY patient_export_insert ON patient_diary_exports FOR INSERT TO medbook_clinic WITH CHECK (
  (workspace_id,account_id)=(SELECT workspace,account FROM medbook_session_actor() WHERE role='patient') AND
  EXISTS(SELECT FROM patient_data_requests r WHERE r.id=request_id AND r.kind IN ('access','export')));
CREATE POLICY patient_export_read ON patient_diary_exports FOR SELECT TO medbook_clinic USING (
  workspace_id=(SELECT workspace FROM medbook_session_actor()) AND ((SELECT role FROM medbook_session_actor())='admin' OR account_id=(SELECT account FROM medbook_session_actor())));
GRANT INSERT(workspace_id,account_id,request_id),SELECT ON patient_diary_exports TO medbook_clinic;
