import { Pool, type PoolClient } from "pg";

const globalDb = globalThis as typeof globalThis & { medbookPool?: Pool };

export function db() {
  if (!process.env.DATABASE_URL)
    throw new Error(
      "MedBook requires DATABASE_URL. For local development run npm run dev.",
    );
  return (globalDb.medbookPool ??= new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 8,
  }));
}

export async function closePool() {
  await globalDb.medbookPool?.end();
  delete globalDb.medbookPool;
}

export async function transaction<T>(fn: (client: PoolClient) => Promise<T>) {
  const client = await db().connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}
