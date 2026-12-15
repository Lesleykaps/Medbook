import { Pool, type PoolClient } from "pg";
import { z } from "zod";

let pool: Pool | undefined;
function webPool() {
  const value = process.env.MEDBOOK_V2_WEB_DATABASE_URL;
  if (!value) throw new Error("V2 web database is not configured");
  let url: URL;
  try { url = new URL(value); } catch { throw new Error("V2 web database URL is invalid"); }
  if (!["postgres:", "postgresql:"].includes(url.protocol) || !url.hostname || url.pathname === "/")
    throw new Error("V2 web database URL must name a PostgreSQL database");
  return pool ??= new Pool({ connectionString: value, max: 6 });
}

export const profileInput = z.object({
  publicName: z.string().trim().min(2).max(160),
  title: z.string().trim().min(2).max(160),
  biography: z.string().trim().max(3000),
  qualifications: z.string().trim().max(1000).optional(),
  languages: z.string().trim().max(300).optional(),
});

export async function asPractitioner<T>(token: string, action: (client: PoolClient) => Promise<T>) {
  const client = await webPool().connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT set_config('medbook.session_token',$1,true)", [token]);
    const result = await action(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally { client.release(); }
}

export async function ownProfile(client: PoolClient) {
  const result = await client.query<{ id: string; public_name: string | null; title: string | null; biography: string | null;
    qualifications: string; languages: string;
    profession_id: string | null; booking_notice_hours: number; cancellation_notice_hours: number; accepts_new_patients: boolean;
    confirmation_mode: "instant" | "review"; review_window_hours: number;
    publication_enabled: boolean; verification_status: string; slug: string }>(
    "SELECT id,public_name,title,biography,qualifications,languages,profession_id,booking_notice_hours,cancellation_notice_hours,accepts_new_patients,confirmation_mode,review_window_hours,publication_enabled,verification_status,slug FROM medbook_v2.practitioner_workspaces WHERE owner_user_id=medbook_v2.actor_id()");
  return result.rows[0] ?? null;
}
export async function professions(client: PoolClient) {
  const result = await client.query<{ id: string; name: string }>("SELECT id,name FROM medbook_v2.professions WHERE active ORDER BY name");
  return result.rows;
}
export async function specialties(client: PoolClient, professionId: string | null) {
  if (!professionId) return { available: [], selected: [] as string[] };
  const available = await client.query<{ id: string; name: string }>(
    "SELECT id,name FROM medbook_v2.specialties WHERE profession_id=$1 ORDER BY name", [professionId]);
  const selected = await client.query<{ specialty_id: string }>(
    "SELECT specialty_id FROM medbook_v2.practitioner_specialties WHERE practitioner_id=(SELECT id FROM medbook_v2.practitioner_workspaces WHERE owner_user_id=medbook_v2.actor_id())");
  return { available: available.rows, selected: selected.rows.map(row => row.specialty_id) };
}
export async function saveSpecialty(client: PoolClient, specialtyId: string, selected: boolean) {
  const id = z.uuid().parse(specialtyId);
  if (selected) {
    const result = await client.query(
      `INSERT INTO medbook_v2.practitioner_specialties(practitioner_id,specialty_id)
       SELECT p.id,$1 FROM medbook_v2.practitioner_workspaces p JOIN medbook_v2.specialties s ON s.id=$1
       WHERE p.owner_user_id=medbook_v2.actor_id() AND p.profession_id=s.profession_id
       ON CONFLICT DO NOTHING RETURNING specialty_id`, [id]);
    return result.rowCount === 1;
  }
  const result = await client.query(
    `DELETE FROM medbook_v2.practitioner_specialties WHERE specialty_id=$1 AND practitioner_id=(
       SELECT id FROM medbook_v2.practitioner_workspaces WHERE owner_user_id=medbook_v2.actor_id()) RETURNING specialty_id`, [id]);
  return result.rowCount === 1;
}
export const settingsInput = z.object({ professionId: z.uuid(), bookingNoticeHours: z.coerce.number().int().min(0).max(720),
  cancellationNoticeHours: z.coerce.number().int().min(0).max(720), acceptsNewPatients: z.boolean(),
  confirmationMode: z.enum(["instant","review"]), reviewWindowHours: z.coerce.number().int().min(1).max(168) });
export async function saveSettings(client: PoolClient, input: z.input<typeof settingsInput>) {
  const data = settingsInput.parse(input);
  const result = await client.query(
    `UPDATE medbook_v2.practitioner_workspaces SET profession_id=$1,booking_notice_hours=$2,
       cancellation_notice_hours=$3,accepts_new_patients=$4,confirmation_mode=$5,review_window_hours=$6
     WHERE owner_user_id=medbook_v2.actor_id() AND EXISTS(SELECT 1 FROM medbook_v2.professions WHERE id=$1 AND active)
     RETURNING id`, [data.professionId,data.bookingNoticeHours,data.cancellationNoticeHours,data.acceptsNewPatients,
       data.confirmationMode,data.reviewWindowHours]);
  if (result.rowCount) await client.query(
    `DELETE FROM medbook_v2.practitioner_specialties WHERE practitioner_id=(
       SELECT id FROM medbook_v2.practitioner_workspaces WHERE owner_user_id=medbook_v2.actor_id())
       AND specialty_id NOT IN (SELECT id FROM medbook_v2.specialties WHERE profession_id=$1)`, [data.professionId]);
  return result.rowCount === 1;
}
export async function saveProfile(client: PoolClient, input: z.input<typeof profileInput>) {
  const data = profileInput.parse(input);
  const result = await client.query(
    "UPDATE medbook_v2.practitioner_workspaces SET public_name=$1,title=$2,biography=$3,qualifications=COALESCE($4,qualifications),languages=COALESCE($5,languages) WHERE owner_user_id=medbook_v2.actor_id() RETURNING id",
    [data.publicName, data.title, data.biography, data.qualifications ?? null, data.languages ?? null]);
  return result.rowCount === 1;
}

const locationInput = z.object({ label: z.string().trim().min(2).max(120), city: z.string().trim().min(2).max(120),
  address: z.string().trim().min(4).max(300) });
export async function ownLocations(client: PoolClient) {
  return (await client.query<{ id: string; label: string; city: string; address: string; active: boolean }>(
    `SELECT l.id,l.label,l.city,l.address,l.active FROM medbook_v2.locations l
     JOIN medbook_v2.practitioner_workspaces p ON p.id=l.practitioner_id
     WHERE p.owner_user_id=medbook_v2.actor_id() ORDER BY l.active DESC,l.city,l.label`)).rows;
}
export async function saveLocation(client: PoolClient, input: z.input<typeof locationInput>, id?: string) {
  const value = locationInput.parse(input);
  if (id) {
    const locationId = z.uuid().parse(id);
    return (await client.query(`UPDATE medbook_v2.locations l SET label=$2,city=$3,address=$4
      WHERE l.id=$1 AND l.practitioner_id=(SELECT id FROM medbook_v2.practitioner_workspaces WHERE owner_user_id=medbook_v2.actor_id()) RETURNING id`,
      [locationId,value.label,value.city,value.address])).rowCount === 1;
  }
  const count = await client.query<{ count: number }>(`SELECT count(*)::int AS count FROM medbook_v2.locations l
    JOIN medbook_v2.practitioner_workspaces p ON p.id=l.practitioner_id WHERE p.owner_user_id=medbook_v2.actor_id()`);
  if (count.rows[0].count >= 5) return false;
  return (await client.query(`INSERT INTO medbook_v2.locations(practitioner_id,label,city,address)
    SELECT id,$1,$2,$3 FROM medbook_v2.practitioner_workspaces WHERE owner_user_id=medbook_v2.actor_id() RETURNING id`,
    [value.label,value.city,value.address])).rowCount === 1;
}
export async function setLocationActive(client: PoolClient, id: string, active: boolean) {
  const locationId = z.uuid().parse(id);
  return (await client.query(`UPDATE medbook_v2.locations l SET active=$2 WHERE l.id=$1
    AND l.practitioner_id=(SELECT id FROM medbook_v2.practitioner_workspaces WHERE owner_user_id=medbook_v2.actor_id()) RETURNING id`,
    [locationId,active])).rowCount === 1;
}

export const serviceInput = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(1000),
  durationMinutes: z.coerce.number().int().min(5).max(480),
  feeMajor: z.string().regex(/^\d+(\.\d{1,2})?$/).refine(value => Number(value) <= 1000000),
  currency: z.enum(["USD", "ZWL"]),
});
export async function ownServices(client: PoolClient) {
  const result = await client.query<{ id: string; name: string; description: string | null; duration_minutes: number; fee_minor: number; currency: string; active: boolean }>(
    "SELECT s.id,s.name,s.description,s.duration_minutes,s.fee_minor,s.currency,s.active FROM medbook_v2.services s JOIN medbook_v2.practitioner_workspaces p ON p.id=s.practitioner_id WHERE p.owner_user_id=medbook_v2.actor_id() ORDER BY s.name");
  return result.rows;
}
export async function setServiceActive(client: PoolClient, id: string, active: boolean) {
  const serviceId = z.uuid().parse(id);
  const result = await client.query(
    `UPDATE medbook_v2.services SET active=$2 WHERE id=$1 AND EXISTS(
       SELECT 1 FROM medbook_v2.practitioner_workspaces p WHERE p.id=practitioner_id AND p.owner_user_id=medbook_v2.actor_id())
     RETURNING id`, [serviceId,active]);
  return result.rowCount === 1;
}
export async function editService(client: PoolClient, id: string, input: z.input<typeof serviceInput>) {
  const serviceId = z.uuid().parse(id);
  const data = serviceInput.parse(input);
  const [whole, cents = ""] = data.feeMajor.split(".");
  const feeMinor = Number(whole) * 100 + Number(cents.padEnd(2, "0"));
  const result = await client.query(
    `UPDATE medbook_v2.services SET name=$2,description=$3,duration_minutes=$4,fee_minor=$5,currency=$6
     WHERE id=$1 AND EXISTS(SELECT 1 FROM medbook_v2.practitioner_workspaces p
       WHERE p.id=practitioner_id AND p.owner_user_id=medbook_v2.actor_id()) RETURNING id`,
    [serviceId,data.name,data.description,data.durationMinutes,feeMinor,data.currency]);
  return result.rowCount === 1;
}
export async function addService(client: PoolClient, input: z.input<typeof serviceInput>) {
  const data = serviceInput.parse(input);
  const [whole, cents = ""] = data.feeMajor.split(".");
  const feeMinor = Number(whole) * 100 + Number(cents.padEnd(2, "0"));
  const result = await client.query(
    `INSERT INTO medbook_v2.services(practitioner_id,name,description,duration_minutes,fee_minor,currency)
     SELECT id,$1,$2,$3,$4,$5 FROM medbook_v2.practitioner_workspaces WHERE owner_user_id=medbook_v2.actor_id()
     RETURNING id`, [data.name, data.description, data.durationMinutes, feeMinor, data.currency]);
  return result.rowCount === 1;
}

export const availabilityInput = z.object({
  weekday: z.coerce.number().int().min(1).max(7),
  startsLocal: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  endsLocal: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
}).refine(value => value.startsLocal < value.endsLocal);
export async function ownAvailability(client: PoolClient) {
  const result = await client.query<{ id: string; weekday: number; starts_local: string; ends_local: string }>(
    "SELECT r.id,r.weekday,r.starts_local::text,r.ends_local::text FROM medbook_v2.availability_rules r JOIN medbook_v2.practitioner_workspaces p ON p.id=r.practitioner_id WHERE p.owner_user_id=medbook_v2.actor_id() ORDER BY r.weekday");
  return result.rows;
}
export async function addAvailability(client: PoolClient, input: z.input<typeof availabilityInput>) {
  const data = availabilityInput.parse(input);
  const result = await client.query(
    `INSERT INTO medbook_v2.availability_rules(practitioner_id,weekday,starts_local,ends_local,timezone)
     SELECT id,$1,$2,$3,'Africa/Harare' FROM medbook_v2.practitioner_workspaces
     WHERE owner_user_id=medbook_v2.actor_id() ON CONFLICT(practitioner_id,weekday) DO NOTHING RETURNING id`,
    [data.weekday, data.startsLocal, data.endsLocal]);
  return result.rowCount === 1;
}
export async function editAvailability(client: PoolClient, id: string, input: z.input<typeof availabilityInput>) {
  const ruleId = z.uuid().parse(id);
  const data = availabilityInput.parse(input);
  const result = await client.query(
    `UPDATE medbook_v2.availability_rules SET starts_local=$2,ends_local=$3
     WHERE id=$1 AND weekday=$4 AND EXISTS(SELECT 1 FROM medbook_v2.practitioner_workspaces p
       WHERE p.id=practitioner_id AND p.owner_user_id=medbook_v2.actor_id()) RETURNING id`,
    [ruleId,data.startsLocal,data.endsLocal,data.weekday]);
  return result.rowCount === 1;
}
export const exceptionInput = z.object({
  startsLocal: z.string().regex(/^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/),
  endsLocal: z.string().regex(/^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/),
}).refine(value => value.startsLocal < value.endsLocal);
export async function ownExceptions(client: PoolClient) {
  const result = await client.query<{ id: string; starts_local: string; ends_local: string }>(
    `SELECT e.id,to_char(e.starts_at AT TIME ZONE 'Africa/Harare','YYYY-MM-DD HH24:MI') AS starts_local,
      to_char(e.ends_at AT TIME ZONE 'Africa/Harare','YYYY-MM-DD HH24:MI') AS ends_local
     FROM medbook_v2.availability_exceptions e JOIN medbook_v2.practitioner_workspaces p ON p.id=e.practitioner_id
     WHERE p.owner_user_id=medbook_v2.actor_id() AND e.ends_at>now() ORDER BY e.starts_at LIMIT 50`);
  return result.rows;
}
export async function addException(client: PoolClient, input: z.input<typeof exceptionInput>) {
  const data = exceptionInput.parse(input);
  const result = await client.query(
    `INSERT INTO medbook_v2.availability_exceptions(practitioner_id,starts_at,ends_at,kind)
     SELECT id,$1::timestamp AT TIME ZONE 'Africa/Harare',$2::timestamp AT TIME ZONE 'Africa/Harare','closed'
     FROM medbook_v2.practitioner_workspaces WHERE owner_user_id=medbook_v2.actor_id()
     RETURNING id`, [data.startsLocal.replace('T',' '),data.endsLocal.replace('T',' ')]);
  return result.rowCount === 1;
}
export async function removeException(client: PoolClient, id: string) {
  const exceptionId = z.uuid().parse(id);
  const result = await client.query(
    `DELETE FROM medbook_v2.availability_exceptions WHERE id=$1 AND practitioner_id=(
      SELECT id FROM medbook_v2.practitioner_workspaces WHERE owner_user_id=medbook_v2.actor_id()) RETURNING id`, [exceptionId]);
  return result.rowCount === 1;
}
export async function applicationHistory(client: PoolClient) {
  const applications = await client.query<{ id: string; version: number; status: string; decision_note: string | null; submitted_at: Date | null; decided_at: Date | null }>(
    `SELECT a.id,a.version,a.status,a.decision_note,a.submitted_at,a.decided_at
     FROM medbook_v2.verification_applications a JOIN medbook_v2.practitioner_workspaces p ON p.id=a.practitioner_id
     WHERE p.owner_user_id=medbook_v2.actor_id() ORDER BY a.version DESC`);
  const latest = applications.rows[0];
  const evidence = latest ? await client.query<{ filename: string; scan_status: string }>(
    "SELECT filename,scan_status FROM medbook_v2.credential_evidence WHERE application_id=$1 ORDER BY uploaded_at DESC", [latest.id]) : null;
  return { applications: applications.rows, evidence: evidence?.rows ?? [] };
}
