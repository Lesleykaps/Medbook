GRANT INSERT(practitioner_id,name,description,duration_minutes,fee_minor,currency)
  ON medbook_v2.services TO medbook_v2_web;
CREATE POLICY insert_own_service ON medbook_v2.services FOR INSERT TO medbook_v2_web
  WITH CHECK (EXISTS (SELECT 1 FROM medbook_v2.practitioner_workspaces p
    WHERE p.id=practitioner_id AND p.owner_user_id=medbook_v2.actor_id()));
