INSERT INTO medbook_v2.specialties(profession_id,slug,name)
SELECT p.id,v.slug,v.name FROM medbook_v2.professions p JOIN (VALUES
  ('general-practice','family-medicine','Family medicine'),
  ('general-practice','chronic-care','Chronic care'),
  ('dentistry','preventive-dentistry','Preventive dentistry'),
  ('physiotherapy','sports-rehabilitation','Sports rehabilitation'),
  ('mental-health','counselling','Counselling'),
  ('nutrition','clinical-nutrition','Clinical nutrition'),
  ('pediatrics','child-health','Child health')
) AS v(profession_slug,slug,name) ON v.profession_slug=p.slug
ON CONFLICT(profession_id,slug) DO NOTHING;
GRANT SELECT,INSERT,DELETE ON medbook_v2.practitioner_specialties TO medbook_v2_web;
CREATE POLICY own_specialties_read ON medbook_v2.practitioner_specialties FOR SELECT TO medbook_v2_web USING (
  EXISTS(SELECT 1 FROM medbook_v2.practitioner_workspaces p WHERE p.id=practitioner_id AND p.owner_user_id=medbook_v2.actor_id()));
CREATE POLICY own_specialties_add ON medbook_v2.practitioner_specialties FOR INSERT TO medbook_v2_web WITH CHECK (
  EXISTS(SELECT 1 FROM medbook_v2.practitioner_workspaces p JOIN medbook_v2.specialties s ON s.id=specialty_id
    WHERE p.id=practitioner_id AND p.owner_user_id=medbook_v2.actor_id() AND p.profession_id=s.profession_id));
CREATE POLICY own_specialties_remove ON medbook_v2.practitioner_specialties FOR DELETE TO medbook_v2_web USING (
  EXISTS(SELECT 1 FROM medbook_v2.practitioner_workspaces p WHERE p.id=practitioner_id AND p.owner_user_id=medbook_v2.actor_id()));
GRANT SELECT ON medbook_v2.practitioner_specialties TO medbook_v2_public;
CREATE POLICY public_practitioner_specialties ON medbook_v2.practitioner_specialties FOR SELECT TO medbook_v2_public USING (
  EXISTS(SELECT 1 FROM medbook_v2.practitioner_workspaces p WHERE p.id=practitioner_id));
