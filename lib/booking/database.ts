import { Pool, type PoolClient } from "pg";

const state = globalThis as typeof globalThis & {
  medbookPools?: Map<string, Pool>;
};

export function poolFor(url: string | undefined): Pool {
  if (!url) throw new Error("MedBook database connection is not configured.");
  const pools = (state.medbookPools ??= new Map<string, Pool>());
  let pool = pools.get(url);
  if (!pool) {
    pool = new Pool({ connectionString: url, max: 8 });
    pools.set(url, pool);
  }
  return pool;
}

// Raw connection for migration/fixture tools. Request handlers use clinic-database
// or an explicitly identified cross-practice service.
export const db = () => poolFor(process.env.DATABASE_URL);

export async function closePool() {
  const pools = state.medbookPools;
  delete state.medbookPools;
  await Promise.all(Array.from(pools?.values() ?? [], (pool) => pool.end()));
}

export async function transactionOn<T>(
  pool: Pool,
  fn: (client: PoolClient) => Promise<T>,
  readSnapshot = false,
) {
  const client = await pool.connect();
  let discard = false;
  try {
    await client.query(
      readSnapshot
        ? "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY"
        : "BEGIN",
    );
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      discard = true;
    }
    throw error;
  } finally {
    client.release(discard);
  }
}

export const transaction = <T>(fn: (client: PoolClient) => Promise<T>) =>
  transactionOn(db(), fn);
