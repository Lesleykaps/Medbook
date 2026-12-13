GRANT SELECT ON medbook_v2.audit_events TO medbook_v2_auth;
CREATE POLICY auth_audit_read ON medbook_v2.audit_events FOR SELECT TO medbook_v2_auth USING (true);
