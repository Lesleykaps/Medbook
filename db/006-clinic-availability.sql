-- Keep individual slot identities and manual blocks when weekly hours change.
ALTER TABLE schedule_slots ADD COLUMN published boolean NOT NULL DEFAULT true;

CREATE TABLE doctor_calendars (
  workspace_id uuid NOT NULL,
  doctor_id text NOT NULL,
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  published_through date,
  PRIMARY KEY (workspace_id,doctor_id),
  FOREIGN KEY (workspace_id,doctor_id) REFERENCES doctors(workspace_id,id)
);
CREATE TABLE weekly_hours (
  workspace_id uuid NOT NULL,
  doctor_id text NOT NULL,
  weekday smallint NOT NULL CHECK (weekday BETWEEN 1 AND 7),
  start_minute smallint NOT NULL CHECK (start_minute >= 0 AND start_minute % 30 = 0),
  end_minute smallint NOT NULL CHECK (end_minute <= 1440 AND end_minute % 30 = 0 AND end_minute > start_minute),
  PRIMARY KEY (workspace_id,doctor_id,weekday,start_minute),
  FOREIGN KEY (workspace_id,doctor_id) REFERENCES doctor_calendars
);
CREATE TABLE doctor_days_off (
  workspace_id uuid NOT NULL,
  doctor_id text NOT NULL,
  day date NOT NULL,
  PRIMARY KEY (workspace_id,doctor_id,day),
  FOREIGN KEY (workspace_id,doctor_id) REFERENCES doctor_calendars
);

-- Import the existing roster once. Blocked and booked times are part of the
-- underlying work week. Keep every already-published slot as it was.
CREATE FUNCTION medbook_import_calendar(ws uuid, clinician text) RETURNS boolean
LANGUAGE plpgsql AS $$
DECLARE last_day date;
BEGIN
  SELECT (max(starts_at) AT TIME ZONE 'Africa/Harare')::date INTO last_day
    FROM schedule_slots WHERE workspace_id=ws AND doctor_id=clinician;
  INSERT INTO doctor_calendars(workspace_id,doctor_id,published_through)
    VALUES (ws,clinician,last_day) ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN RETURN false; END IF;
  WITH local_times AS (
    SELECT starts_at AT TIME ZONE 'Africa/Harare' AS ts FROM schedule_slots
    WHERE workspace_id=ws AND doctor_id=clinician
      AND starts_at >= ((last_day-27)::timestamp AT TIME ZONE 'Africa/Harare')
  ), clocks AS (
    SELECT DISTINCT extract(isodow FROM ts)::int AS weekday,
      (extract(hour FROM ts)*60+extract(minute FROM ts))::int AS minute FROM local_times
  ), runs AS (
    SELECT *, minute-30*row_number() OVER (PARTITION BY weekday ORDER BY minute) AS run FROM clocks
  )
  INSERT INTO weekly_hours(workspace_id,doctor_id,weekday,start_minute,end_minute)
    SELECT ws,clinician,weekday,min(minute),max(minute)+30 FROM runs GROUP BY weekday,run;
  RETURN true;
END $$;

SELECT medbook_import_calendar(workspace_id,doctor_id) FROM doctor_profiles;

CREATE FUNCTION medbook_publish_calendar(ws uuid, clinician text, rebuild boolean DEFAULT false)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  today date := (now() AT TIME ZONE 'Africa/Harare')::date;
  horizon date := today+28;
  first_day date;
  service text;
BEGIN
  SELECT CASE WHEN rebuild THEN today ELSE greatest(today,c.published_through+1) END,
         p.visit_type_id INTO first_day,service
    FROM doctor_calendars c JOIN doctor_profiles p USING(workspace_id,doctor_id)
    WHERE c.workspace_id=ws AND c.doctor_id=clinician
      AND (rebuild OR c.published_through IS NULL OR c.published_through<horizon)
    FOR UPDATE OF c;
  IF NOT FOUND THEN RETURN; END IF;

  WITH days AS (
    SELECT first_day+i AS day FROM generate_series(0,horizon-first_day) i
  ), desired AS MATERIALIZED (
    SELECT ((d.day::timestamp + make_interval(mins=>m.minute)) AT TIME ZONE 'Africa/Harare') AS starts_at
    FROM days d JOIN weekly_hours h ON h.workspace_id=ws AND h.doctor_id=clinician
      AND h.weekday=extract(isodow FROM d.day)
    CROSS JOIN LATERAL generate_series(h.start_minute::int,h.end_minute::int-30,30) m(minute)
    WHERE NOT EXISTS (SELECT 1 FROM doctor_days_off x
      WHERE x.workspace_id=ws AND x.doctor_id=clinician AND x.day=d.day)
  ), withdrawn AS (
    UPDATE schedule_slots s SET published=false
    WHERE rebuild AND s.workspace_id=ws AND s.doctor_id=clinician AND s.published AND s.starts_at>now()
      AND NOT EXISTS (SELECT 1 FROM desired d WHERE d.starts_at=s.starts_at)
  )
  INSERT INTO schedule_slots(workspace_id,doctor_id,visit_type_id,starts_at)
    SELECT ws,clinician,service,d.starts_at FROM desired d WHERE d.starts_at>now() ORDER BY d.starts_at
    ON CONFLICT (workspace_id,doctor_id,starts_at)
    DO UPDATE SET published=true WHERE NOT schedule_slots.published;
  UPDATE doctor_calendars SET published_through=horizon WHERE workspace_id=ws AND doctor_id=clinician;
END $$;

CREATE FUNCTION medbook_roll_calendars(ws uuid DEFAULT NULL, clinician text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE c record;
BEGIN
  FOR c IN SELECT a.workspace_id,a.doctor_id FROM doctor_calendars a
    JOIN workspaces w ON w.id=a.workspace_id
    WHERE (a.published_through IS NULL OR a.published_through<(now() AT TIME ZONE 'Africa/Harare')::date+28)
      AND (ws=a.workspace_id OR (ws IS NULL AND NOT w.demo))
      AND (clinician IS NULL OR clinician=a.doctor_id)
    ORDER BY a.workspace_id,a.doctor_id
  LOOP
    PERFORM medbook_publish_calendar(c.workspace_id,c.doctor_id);
  END LOOP;
END $$;

ALTER FUNCTION seed_demo_directory(uuid) RENAME TO medbook_seed_demo_defaults;
CREATE FUNCTION seed_demo_directory(ws uuid) RETURNS void LANGUAGE plpgsql AS $$
DECLARE clinician text; imported boolean;
BEGIN
  PERFORM 1 FROM doctor_calendars WHERE workspace_id=ws ORDER BY doctor_id FOR UPDATE;
  PERFORM medbook_seed_demo_defaults(ws);
  FOR clinician IN SELECT doctor_id FROM doctor_profiles WHERE workspace_id=ws ORDER BY doctor_id LOOP
    imported := medbook_import_calendar(ws,clinician);
    PERFORM medbook_publish_calendar(ws,clinician,NOT imported);
  END LOOP;
END $$;
