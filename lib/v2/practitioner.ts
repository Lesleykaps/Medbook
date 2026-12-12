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
