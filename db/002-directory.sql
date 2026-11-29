CREATE TABLE doctor_profiles (
  workspace_id uuid NOT NULL,
  doctor_id text NOT NULL,
  slug text NOT NULL CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  visit_type_id text NOT NULL,
  discipline text NOT NULL,
  biography text NOT NULL,
  languages text[] NOT NULL,
  qualifications text NOT NULL,
  portrait text,
  PRIMARY KEY (workspace_id,doctor_id),
  UNIQUE (workspace_id,slug),
  FOREIGN KEY (workspace_id,visit_type_id,doctor_id) REFERENCES visit_types(workspace_id,id,doctor_id)
);

-- Seed only fictional workspaces. Keep existing appointments and blocked slots intact.
CREATE FUNCTION seed_demo_directory(ws uuid) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  p record;
  service_id text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM workspaces WHERE id=ws AND demo) THEN
    RAISE EXCEPTION 'Expected a demo workspace';
  END IF;
  FOR p IN SELECT * FROM (VALUES
    ('doctor','dr-tendai-moyo','Dr. Tendai Moyo','General practitioner','General practice','harare','Acacia Family Clinic','Harare','General consultation',3500,'MBChB, MRCGP',ARRAY['English','Shona'],'Dr. Moyo sees adults and families for routine consultations, preventive care and follow-up visits.','/clinic-consultation.webp'),
    ('d2','dr-sarah-ncube','Dr. Sarah Ncube','Gynaecologist','Gynaecology','avenues','Avenues Clinic','Harare','Gynaecology consultation',5000,'MBChB, MMed O&G',ARRAY['English','Shona','Ndebele'],'Dr. Ncube offers consultations for women’s health, reproductive health and ongoing gynaecological care.','/doctors/sarah-ncube.webp'),
    ('d3','dr-farai-mutasa','Dr. Farai Mutasa','Dentist','Dentistry','borrowdale','Borrowdale Dental Practice','Harare','Dental consultation',4000,'BDS, MFDS RCS',ARRAY['English','Shona'],'Dr. Mutasa provides dental assessments, preventive oral care and restorative consultations for families.','/doctors/farai-mutasa.webp'),
    ('d4','dr-rumbi-chigwe','Dr. Rumbi Chigwe','Paediatrician','Paediatrics','west-end','West End Clinic','Harare','Paediatric consultation',4500,'MBChB, FCPaed',ARRAY['English','Shona'],'Dr. Chigwe cares for infants, children and adolescents, including routine check-ups and follow-up visits.',NULL),
    ('d5','dr-simba-dube','Dr. Simba Dube','Ophthalmologist','Ophthalmology','eye-centre','Eye Centre','Bulawayo','Eye consultation',5000,'MBChB, FCOphth',ARRAY['English','Ndebele','Shona'],'Dr. Dube offers eye examinations and consultations for changes in vision and ongoing eye care.',NULL),
    ('d6','dr-nyasha-mlambo','Dr. Nyasha Mlambo','Dermatologist','Dermatology','avondale','Avondale Skin Clinic','Harare','Skin consultation',4500,'MBChB, MMed Dermatology',ARRAY['English','Shona'],'Dr. Mlambo sees patients for consultations about skin, hair and nail concerns.',NULL),
    ('d7','dr-takunda-chirwa','Dr. Takunda Chirwa','Cardiologist','Cardiology','heart-centre','Heart Centre','Harare','Cardiology consultation',7000,'MBChB, FCP Cardiology',ARRAY['English','Shona'],'Dr. Chirwa offers heart health assessments, prevention consultations and ongoing cardiovascular care.',NULL),
    ('d8','dr-grace-moyo','Dr. Grace Moyo','General practitioner','General practice','mutare','Mutare Family Clinic','Mutare','General consultation',3000,'MBChB',ARRAY['English','Shona'],'Dr. Moyo provides primary care, routine health checks and follow-up consultations in Mutare.',NULL)
  ) AS seed(id,slug,name,title,discipline,clinic_id,clinic,city,visit,fee,qualifications,languages,bio,portrait)
  LOOP
    service_id := CASE WHEN p.id='doctor' THEN 'consult' ELSE 'consult-' || p.id END;
    INSERT INTO accounts VALUES (ws,p.id,'doctor',p.name) ON CONFLICT DO NOTHING;
    INSERT INTO clinics VALUES (ws,p.clinic_id,p.clinic,p.city) ON CONFLICT DO NOTHING;
    INSERT INTO doctors VALUES (ws,p.id,p.clinic_id,p.title) ON CONFLICT DO NOTHING;
    INSERT INTO visit_types VALUES (ws,service_id,p.id,p.visit,30,p.fee,'USD') ON CONFLICT DO NOTHING;
    INSERT INTO doctor_profiles VALUES (ws,p.id,p.slug,service_id,p.discipline,p.bio,p.languages,p.qualifications,p.portrait) ON CONFLICT DO NOTHING;
    INSERT INTO schedule_slots(workspace_id,doctor_id,visit_type_id,starts_at)
      SELECT ws,p.id,service_id,(d.day + t.clock) AT TIME ZONE 'Africa/Harare'
      FROM (SELECT (now() AT TIME ZONE 'Africa/Harare')::date + i AS day FROM generate_series(1,16) i) d
      CROSS JOIN (VALUES (time '09:00'),('09:30'),('10:00'),('10:30'),('11:00'),('11:30'),('14:00'),('14:30')) t(clock)
      WHERE extract(isodow FROM d.day) <= 5
      ON CONFLICT (workspace_id,doctor_id,starts_at) DO NOTHING;
  END LOOP;
END $$;

SELECT seed_demo_directory(id) FROM workspaces WHERE demo;

