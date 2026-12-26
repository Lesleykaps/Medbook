-- Only editable profile fields are writable by the web role. Publication,
-- suspension, ownership and slug remain controlled by later review services.
GRANT UPDATE(public_name,title,biography) ON medbook_v2.practitioner_workspaces TO medbook_v2_web;
CREATE POLICY update_own_practitioner ON medbook_v2.practitioner_workspaces
  FOR UPDATE TO medbook_v2_web
  USING (owner_user_id=medbook_v2.actor_id())
  WITH CHECK (owner_user_id=medbook_v2.actor_id());
