-- Practitioner-supplied profile details and descriptive consulting locations.
-- The public role can see them only for currently eligible listings.
ALTER TABLE medbook_v2.practitioner_workspaces
  ADD COLUMN qualifications text NOT NULL DEFAULT '',
  ADD COLUMN languages text NOT NULL DEFAULT '';
GRANT UPDATE(qualifications,languages) ON medbook_v2.practitioner_workspaces TO medbook_v2_web;
GRANT SELECT(qualifications,languages) ON medbook_v2.practitioner_workspaces TO medbook_v2_public;

GRANT INSERT(practitioner_id,label,city,address),UPDATE(label,city,address,active)
  ON medbook_v2.locations TO medbook_v2_web;
CREATE POLICY insert_own_location ON medbook_v2.locations FOR INSERT TO medbook_v2_web
  WITH CHECK (EXISTS (SELECT 1 FROM medbook_v2.practitioner_workspaces p
    WHERE p.id=practitioner_id AND p.owner_user_id=medbook_v2.actor_id()));
CREATE POLICY update_own_location ON medbook_v2.locations FOR UPDATE TO medbook_v2_web
  USING (EXISTS (SELECT 1 FROM medbook_v2.practitioner_workspaces p
    WHERE p.id=practitioner_id AND p.owner_user_id=medbook_v2.actor_id()))
  WITH CHECK (EXISTS (SELECT 1 FROM medbook_v2.practitioner_workspaces p
    WHERE p.id=practitioner_id AND p.owner_user_id=medbook_v2.actor_id()));

GRANT SELECT(id,practitioner_id,label,city,address,active) ON medbook_v2.locations TO medbook_v2_public;
CREATE POLICY public_consulting_location ON medbook_v2.locations FOR SELECT TO medbook_v2_public USING (
  active AND EXISTS (SELECT 1 FROM medbook_v2.practitioner_workspaces p WHERE p.id=practitioner_id)
);
