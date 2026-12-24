GRANT SELECT,INSERT(practitioner_id,starts_at,ends_at,kind),DELETE
  ON medbook_v2.availability_exceptions TO medbook_v2_web;
CREATE POLICY own_exception_read ON medbook_v2.availability_exceptions FOR SELECT TO medbook_v2_web USING (
  EXISTS(SELECT 1 FROM medbook_v2.practitioner_workspaces p WHERE p.id=practitioner_id AND p.owner_user_id=medbook_v2.actor_id()));
CREATE POLICY own_exception_add ON medbook_v2.availability_exceptions FOR INSERT TO medbook_v2_web WITH CHECK (
  kind='closed' AND EXISTS(SELECT 1 FROM medbook_v2.practitioner_workspaces p
    WHERE p.id=practitioner_id AND p.owner_user_id=medbook_v2.actor_id()));
CREATE POLICY own_exception_remove ON medbook_v2.availability_exceptions FOR DELETE TO medbook_v2_web USING (
  EXISTS(SELECT 1 FROM medbook_v2.practitioner_workspaces p WHERE p.id=practitioner_id AND p.owner_user_id=medbook_v2.actor_id()));
