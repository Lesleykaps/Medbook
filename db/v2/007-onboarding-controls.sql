INSERT INTO medbook_v2.professions(slug,name) VALUES
  ('general-practice','General practice'),('dentistry','Dentistry'),
  ('physiotherapy','Physiotherapy'),('mental-health','Mental health'),
  ('nutrition','Nutrition'),('pediatrics','Pediatrics')
ON CONFLICT(slug) DO NOTHING;
INSERT INTO medbook_v2.specialties(profession_id,slug,name)
SELECT id,slug,name FROM medbook_v2.professions ON CONFLICT(profession_id,slug) DO NOTHING;

GRANT SELECT(id,slug,name,active) ON medbook_v2.professions TO medbook_v2_web;
GRANT SELECT(id,profession_id,slug,name) ON medbook_v2.specialties TO medbook_v2_web;
CREATE POLICY web_professions ON medbook_v2.professions FOR SELECT TO medbook_v2_web USING (active);
CREATE POLICY web_specialties ON medbook_v2.specialties FOR SELECT TO medbook_v2_web USING (true);
GRANT SELECT(profession_id,booking_notice_hours,cancellation_notice_hours,accepts_new_patients)
  ON medbook_v2.practitioner_workspaces TO medbook_v2_web;
GRANT UPDATE(profession_id) ON medbook_v2.practitioner_workspaces TO medbook_v2_web;
GRANT UPDATE(name,description,duration_minutes,fee_minor,currency,active)
  ON medbook_v2.services TO medbook_v2_web;
CREATE POLICY update_own_service ON medbook_v2.services FOR UPDATE TO medbook_v2_web
  USING (EXISTS (SELECT 1 FROM medbook_v2.practitioner_workspaces p
    WHERE p.id=practitioner_id AND p.owner_user_id=medbook_v2.actor_id()))
  WITH CHECK (EXISTS (SELECT 1 FROM medbook_v2.practitioner_workspaces p
    WHERE p.id=practitioner_id AND p.owner_user_id=medbook_v2.actor_id()));
GRANT UPDATE(starts_local,ends_local) ON medbook_v2.availability_rules TO medbook_v2_web;
CREATE POLICY update_own_availability ON medbook_v2.availability_rules FOR UPDATE TO medbook_v2_web
  USING (EXISTS (SELECT 1 FROM medbook_v2.practitioner_workspaces p
    WHERE p.id=practitioner_id AND p.owner_user_id=medbook_v2.actor_id()))
  WITH CHECK (EXISTS (SELECT 1 FROM medbook_v2.practitioner_workspaces p
    WHERE p.id=practitioner_id AND p.owner_user_id=medbook_v2.actor_id()));
