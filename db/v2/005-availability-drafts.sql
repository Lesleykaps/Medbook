GRANT SELECT,INSERT(practitioner_id,weekday,starts_local,ends_local,timezone)
  ON medbook_v2.availability_rules TO medbook_v2_web;
CREATE POLICY read_own_availability ON medbook_v2.availability_rules
  FOR SELECT TO medbook_v2_web USING (EXISTS (
    SELECT 1 FROM medbook_v2.practitioner_workspaces p
    WHERE p.id=practitioner_id AND p.owner_user_id=medbook_v2.actor_id()));
CREATE POLICY insert_own_availability ON medbook_v2.availability_rules
  FOR INSERT TO medbook_v2_web WITH CHECK (EXISTS (
    SELECT 1 FROM medbook_v2.practitioner_workspaces p
    WHERE p.id=practitioner_id AND p.owner_user_id=medbook_v2.actor_id()));
CREATE UNIQUE INDEX one_availability_rule_per_day
  ON medbook_v2.availability_rules(practitioner_id,weekday);
