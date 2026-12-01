import { randomBytes } from "node:crypto";
import pg from "pg";

// Only invoked by the embedded-Postgres launcher. No credentials are persisted.
export async function localDatabaseRoles(ownerUrl) {
  if (new URL(ownerUrl).hostname !== "127.0.0.1")
    throw new Error("Expected a local fixture cluster.");
  const owner = new pg.Client({ connectionString: ownerUrl });
  await owner.connect();
  const urls = {};
  try {
    await owner.query("BEGIN");
    for (const group of ["clinic", "service", "worker"]) {
      const membership = "medbook_" + group;
      // A clean restore needs cluster-wide groups before pg_restore replays
      // database-local policy definitions and privileges.
      if (
        !(
          await owner.query("SELECT FROM pg_roles WHERE rolname=$1", [
            membership,
          ])
        ).rowCount
      )
        await owner.query("CREATE ROLE " + membership + " NOLOGIN");
      const login = "medbook_local_" + group;
      const password = randomBytes(32).toString("hex");
      if (
        !(await owner.query("SELECT FROM pg_roles WHERE rolname=$1", [login]))
          .rowCount
      )
        await owner.query("CREATE ROLE " + login + " LOGIN");
      await owner.query(
        "ALTER ROLE " +
          login +
          " NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS PASSWORD " +
          pg.escapeLiteral(password),
      );
      await owner.query("GRANT " + membership + " TO " + login);
      const url = new URL(ownerUrl);
      url.username = login;
      url.password = password;
      urls[group] = url.href;
    }
    await owner.query("COMMIT");
    return urls;
  } finally {
    await owner.end();
  }
}
