import pg from "pg";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

export async function migrate(url) {
  if (!url) throw new Error("Set DATABASE_URL before running migrations.");
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(645001)");
    await client.query(
      "CREATE TABLE IF NOT EXISTS medbook_migrations (id text PRIMARY KEY)",
    );
    for (const id of [
      "001-booking",
      "002-directory",
      "003-wallet-payments",
      "004-appointment-lifecycle",
      "005-pilot-accounts",
      "006-clinic-availability",
    ]) {
      const applied = await client.query(
        "SELECT id FROM medbook_migrations WHERE id=$1",
        [id],
      );
      if (!applied.rowCount) {
        await client.query(
          await readFile(new URL(`../db/${id}.sql`, import.meta.url), "utf8"),
        );
        await client.query("INSERT INTO medbook_migrations VALUES ($1)", [id]);
      }
    }
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    await client.end();
  }
}
if (import.meta.url === pathToFileURL(process.argv[1]).href)
  await migrate(process.env.DATABASE_URL);
