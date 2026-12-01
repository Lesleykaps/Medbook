import { AsyncLocalStorage } from "node:async_hooks";
import type { PoolClient, QueryResultRow } from "pg";
import { poolFor, transactionOn } from "./database";

const sessions = new AsyncLocalStorage<string>();
const checked = new WeakSet<PoolClient>();

export function withClinicSession<T>(token: string, fn: () => Promise<T>) {
  return sessions.run(token, fn);
}

async function requestToken() {
  const explicit = sessions.getStore();
  if (explicit !== undefined) return explicit;
  const fixture = process.env.MEDBOOK_FIXTURE_DATABASE_URL;
  const tool = Boolean(
    (process.env.NODE_TEST_CONTEXT || process.env.MEDBOOK_FIXTURE_SETUP) &&
    fixture &&
    new URL(fixture).hostname === "127.0.0.1",
  );
  // Fixture preparation can run before a local Next server boots in the same
  // process. Importing request storage at that point would initialize a fake store.
  if (tool && !("AsyncLocalStorage" in globalThis)) return null;
  try {
    const { cookies } = await import("next/headers.js");
    return (await cookies()).get("medbook_session")?.value ?? "";
  } catch (error) {
    // Existing fixture builders call domain methods directly, outside Next.
    // The local launcher supplies an owner URL only to those tool processes.
    if (
      tool &&
      error instanceof Error &&
      error.message.includes("outside a request scope")
    )
      return null;
    throw error;
  }
}

export async function transaction<T>(
  fn: (client: PoolClient) => Promise<T>,
  readSnapshot = false,
) {
  const token = await requestToken();
  if (token === null)
    return transactionOn(
      poolFor(process.env.MEDBOOK_FIXTURE_DATABASE_URL),
      fn,
      readSnapshot,
    );
  const pool = poolFor(
    process.env.MEDBOOK_CLINIC_DATABASE_URL ?? process.env.DATABASE_URL,
  );
  return transactionOn(
    pool,
    async (client) => {
      if (!checked.has(client)) {
        const { rows } = await client.query(`SELECT
        current_user=session_user AND pg_has_role(current_user,'medbook_clinic','USAGE')
        AND NOT EXISTS (SELECT FROM pg_roles r WHERE pg_has_role(current_user,r.oid,'MEMBER') AND
          (r.rolsuper OR r.rolbypassrls OR r.rolcreaterole OR r.rolname IN ('medbook_service','medbook_worker','pg_read_all_data','pg_write_all_data')
           OR EXISTS (SELECT FROM pg_class t JOIN pg_namespace n ON n.oid=t.relnamespace
             WHERE n.nspname='public' AND t.relkind='r' AND t.relowner=r.oid))) AS safe`);
        if (!rows[0].safe)
          throw new Error(
            "The clinic database login must be an isolated non-owner.",
          );
        checked.add(client);
      }
      await client.query("SELECT set_config('medbook.session_token',$1,true)", [
        /^[a-f0-9]{64}$/.test(token) ? token : "",
      ]);
      return fn(client);
    },
    readSnapshot,
  );
}

// Existing callers can supply the same optional row type as pg's promise API.
function query<R extends QueryResultRow = any>(
  sql: string,
  values?: unknown[],
) {
  return transaction((client) => client.query<R>(sql, values));
}

export const db = () => ({ query });
