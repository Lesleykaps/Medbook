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
  const result = await client.query<{ id: string; public_name: string | null; title: string | null; biography: string | null }>(
    "SELECT id,public_name,title,biography FROM medbook_v2.practitioner_workspaces WHERE owner_user_id=medbook_v2.actor_id()");
  return result.rows[0] ?? null;
}
export async function saveProfile(client: PoolClient, input: z.input<typeof profileInput>) {
  const data = profileInput.parse(input);
  const result = await client.query(
    "UPDATE medbook_v2.practitioner_workspaces SET public_name=$1,title=$2,biography=$3 WHERE owner_user_id=medbook_v2.actor_id() RETURNING id",
    [data.publicName, data.title, data.biography]);
  return result.rowCount === 1;
}

export const serviceInput = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(1000),
  durationMinutes: z.coerce.number().int().min(5).max(480),
  feeMajor: z.string().regex(/^\d+(\.\d{1,2})?$/).refine(value => Number(value) <= 1000000),
  currency: z.enum(["USD", "ZWL"]),
});
export async function ownServices(client: PoolClient) {
  const result = await client.query<{ name: string; duration_minutes: number; fee_minor: number; currency: string }>(
    "SELECT s.name,s.duration_minutes,s.fee_minor,s.currency FROM medbook_v2.services s JOIN medbook_v2.practitioner_workspaces p ON p.id=s.practitioner_id WHERE p.owner_user_id=medbook_v2.actor_id() ORDER BY s.name");
  return result.rows;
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
  const result = await client.query<{ weekday: number; starts_local: string; ends_local: string }>(
    "SELECT r.weekday,r.starts_local::text,r.ends_local::text FROM medbook_v2.availability_rules r JOIN medbook_v2.practitioner_workspaces p ON p.id=r.practitioner_id WHERE p.owner_user_id=medbook_v2.actor_id() ORDER BY r.weekday");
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
