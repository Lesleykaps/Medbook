import type { PoolClient } from "pg";
import { availabilityProblem, type AvailabilityDraft, type CalendarSnapshot } from "./calendar";
import { db, transaction } from "./database";
import { BookingError } from "./store";
import type { Actor } from "./types";

export class CalendarChanged extends BookingError {}
type Clinician = { id: string; name: string; clinic: string };

function requireCalendarAccess(actor: Actor, clinician?: string) {
  if (actor.role !== "admin" && !(actor.role === "doctor" && (!clinician || clinician === actor.account)))
    throw new BookingError("This calendar is outside your workspace access.");
}

async function snapshot(client: Pick<PoolClient, "query">, workspace: string, clinician: string) {
  const { rows } = await client.query<CalendarSnapshot>(
    `SELECT c.revision, to_char((now() AT TIME ZONE 'Africa/Harare')::date,'YYYY-MM-DD') AS today,
       COALESCE((SELECT jsonb_agg(jsonb_build_object('weekday',h.weekday,'start',h.start_minute,'end',h.end_minute)
         ORDER BY h.weekday,h.start_minute) FROM weekly_hours h
         WHERE h.workspace_id=c.workspace_id AND h.doctor_id=c.doctor_id), '[]') AS weekly,
       ARRAY(SELECT to_char(x.day,'YYYY-MM-DD') FROM doctor_days_off x
         WHERE x.workspace_id=c.workspace_id AND x.doctor_id=c.doctor_id
         AND x.day >= (now() AT TIME ZONE 'Africa/Harare')::date ORDER BY x.day) AS "daysOff",
       COALESCE((SELECT jsonb_agg(jsonb_build_object('reference',a.reference,'starts_at',s.starts_at,'status',a.status)
         ORDER BY s.starts_at) FROM schedule_slots s JOIN appointments a ON a.workspace_id=s.workspace_id AND a.slot_id=s.id
         WHERE s.workspace_id=c.workspace_id AND s.doctor_id=c.doctor_id AND NOT s.published AND s.starts_at>now()
         AND (a.status='confirmed' OR (a.status='awaiting_payment' AND a.hold_until>now()))), '[]') AS conflicts
     FROM doctor_calendars c WHERE c.workspace_id=$1 AND c.doctor_id=$2`, [workspace, clinician],
  );
  if (!rows[0]) throw new BookingError("Calendar unavailable.");
  return rows[0];
}

export async function availabilityFor(actor: Actor, requestedDoctor?: string) {
  requireCalendarAccess(actor, requestedDoctor);
  const { rows: clinicians } = await db().query<Clinician>(
    `SELECT d.id,a.name,k.name AS clinic FROM doctors d
     JOIN accounts a USING(workspace_id,id) JOIN doctor_calendars c ON c.workspace_id=d.workspace_id AND c.doctor_id=d.id
     JOIN clinics k ON k.workspace_id=d.workspace_id AND k.id=d.clinic_id
     WHERE d.workspace_id=$1 AND ($2::text IS NULL OR d.id=$2) ORDER BY a.name,d.id`,
    [actor.workspace, actor.role === "doctor" ? actor.account : null],
  );
  const clinician = requestedDoctor === undefined ? clinicians[0] : clinicians.find((d) => d.id === requestedDoctor);
  if (!clinician) return { clinicians, clinician: null, calendar: null };
  await db().query("SELECT medbook_roll_calendars($1,$2)", [actor.workspace, clinician.id]);
  return { clinicians, clinician, calendar: await snapshot(db(), actor.workspace, clinician.id) };
}

export async function saveAvailability(actor: Actor, clinician: string, revision: number, draft: AvailabilityDraft) {
  requireCalendarAccess(actor, clinician);
  return transaction(async (client) => {
    const ids = [actor.workspace, clinician];
    const { rows } = await client.query<{ revision: number; today: string }>(
      `SELECT revision, to_char((now() AT TIME ZONE 'Africa/Harare')::date,'YYYY-MM-DD') AS today
       FROM doctor_calendars WHERE workspace_id=$1 AND doctor_id=$2 FOR UPDATE`, ids,
    );
    if (!rows[0]) throw new BookingError("Calendar unavailable.");
    if (revision !== rows[0].revision)
      throw new CalendarChanged("Someone updated these hours. Reload the saved availability before making another change.");
    const problem = availabilityProblem(draft, rows[0].today);
    if (problem) throw new BookingError(problem);
    await client.query("DELETE FROM weekly_hours WHERE workspace_id=$1 AND doctor_id=$2", ids);
    await client.query(
      `INSERT INTO weekly_hours(workspace_id,doctor_id,weekday,start_minute,end_minute)
       SELECT $1,$2,weekday,"start","end" FROM jsonb_to_recordset($3::jsonb) AS h(weekday int,"start" int,"end" int)`,
      [...ids, JSON.stringify(draft.weekly)],
    );
    await client.query("DELETE FROM doctor_days_off WHERE workspace_id=$1 AND doctor_id=$2 AND day >= $3::date", [...ids, rows[0].today]);
    await client.query("INSERT INTO doctor_days_off(workspace_id,doctor_id,day) SELECT $1,$2,day FROM unnest($3::date[]) AS x(day)", [...ids, draft.daysOff]);
    await client.query("UPDATE doctor_calendars SET revision=revision+1 WHERE workspace_id=$1 AND doctor_id=$2", ids);
    await client.query("SELECT medbook_publish_calendar($1,$2,true)", ids);
    return snapshot(client, actor.workspace, clinician);
  });
}
