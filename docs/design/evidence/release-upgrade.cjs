const test = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { randomUUID, randomBytes } = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const net = require("node:net");
const { Client } = require("pg");

const tag = "v0.1.0-pilot.1";
const git = (...args) =>
  execFileSync("git", args, { encoding: "utf8", windowsHide: true });
async function baseline(client) {
  const files = git("ls-tree", "-r", "--name-only", tag, "--", "db")
    .trim()
    .split(/\r?\n/)
    .filter((f) => /^db\/\d{3}-[a-z-]+\.sql$/.test(f))
    .sort();
  assert.equal(files.length, 6);
  await client.query("BEGIN");
  try {
    await client.query("CREATE TABLE medbook_migrations (id text PRIMARY KEY)");
    for (const file of files) {
      await client.query(git("show", tag + ":" + file));
      await client.query("INSERT INTO medbook_migrations VALUES($1)", [
        path.basename(file, ".sql"),
      ]);
    }
    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  }
}

async function seed(client, workspace) {
  await client.query(
    "SELECT set_config('medbook.fixture_workspace',$1,false)",
    [workspace],
  );
  await client.query(`DO $seed$ DECLARE ws uuid:=current_setting('medbook.fixture_workspace')::uuid;
    at_time timestamptz:=((now() AT TIME ZONE 'Africa/Harare')::date + 3 + time '11:00') AT TIME ZONE 'Africa/Harare';
    slot bigint; ref text;
    BEGIN
      INSERT INTO workspaces(id) VALUES(ws);
      INSERT INTO accounts(workspace_id,id,role,name) VALUES(ws,'patient','patient','Fictional Patient'),(ws,'doctor','doctor','Fictional Doctor'),(ws,'admin','admin','Fictional Coordinator');
      INSERT INTO clinics VALUES(ws,'pilot-clinic','Fictional Legacy Clinic','Harare');
      INSERT INTO doctors VALUES(ws,'doctor','pilot-clinic','General practice');
      INSERT INTO visit_types VALUES(ws,'visit','doctor','Pilot consultation',30,3500,'USD');
      INSERT INTO doctor_profiles VALUES(ws,'doctor','fictional-doctor','visit','General practice','Fictional profile','{English}','{}',NULL);
      FOREACH ref IN ARRAY ARRAY['MB-LEGACY1','MB-LEGACY2'] LOOP
        INSERT INTO schedule_slots(workspace_id,doctor_id,visit_type_id,starts_at) VALUES(ws,'doctor','visit',at_time) RETURNING id INTO slot;
        INSERT INTO appointments(workspace_id,reference,slot_id,patient_id,status) VALUES(ws,ref,slot,'patient','confirmed');
        INSERT INTO payments(workspace_id,reference,amount_cents,currency,method,status) VALUES(ws,ref,3500,'USD','clinic','due');
        at_time:=at_time+interval '30 minutes';
      END LOOP;
      UPDATE appointments SET status='cancelled',revision=revision+1 WHERE workspace_id=ws AND reference='MB-LEGACY2';
      UPDATE payments SET status='void' WHERE workspace_id=ws AND reference='MB-LEGACY2';
    END $seed$`);
}
async function diary(client) {
  const appointments = (
    await client.query(
      "SELECT reference,status,patient_id,slot_id,doctor_id,starts_at,created_at,minutes,amount_cents,currency,payment FROM appointment_detail ORDER BY reference",
    )
  ).rows;
  const notices = (
    await client.query(
      "SELECT id,reference,revision,kind,channel,visit_at,due_at,status FROM appointment_notifications ORDER BY id",
    )
  ).rows;
  return { appointments, notices };
}
test(
  "the tagged pilot diary survives upgrade and a repeated migration",
  { timeout: 90000 },
  async () => {
    const { default: EmbeddedPostgres } = await import("embedded-postgres");
    const { migrate } = await import("../../../scripts/migrate.mjs");
    const { visitsFor } = require("../../../lib/booking/store.ts");
    const { withClinicSession } = require("../../../lib/booking/clinic-database.ts");
    const { newSession } = require("../../../lib/booking/identity.ts");
    const { localDatabaseRoles } = await import("../../../scripts/local-database-roles.mjs");
    const { closePool } = require("../../../lib/booking/database.ts");
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "medbook-upgrade-"));
    const server = net.createServer();
    await new Promise((done, fail) =>
      server.once("error", fail).listen(0, "127.0.0.1", done),
    );
    const port = server.address().port;
    await new Promise((done) => server.close(done));
    const password = randomBytes(24).toString("hex"),
      url =
        "postgresql://medbook:" + password + "@127.0.0.1:" + port + "/postgres";
    const pg = new EmbeddedPostgres({
      databaseDir: path.join(root, "pgdata"),
      port,
      user: "medbook",
      password,
      persistent: true,
      autoRehydrateSymlinks: true,
      authMethod: "scram-sha-256",
      initdbFlags: ["--encoding=UTF8", "--locale=C"],
      postgresFlags: ["-h", "127.0.0.1"],
      onLog: () => {},
      onError: () => {},
    });
    const original = process.env.MEDBOOK_CLINIC_DATABASE_URL;
    let client,
      started = false;
    try {
      await pg.initialise();
      await pg.start();
      started = true;
      client = new Client({ connectionString: url });
      await client.connect();
      assert.equal(
        await fs.realpath(
          (await client.query("SHOW data_directory")).rows[0].data_directory,
        ),
        await fs.realpath(path.join(root, "pgdata")),
      );
      await baseline(client);
      const ws = randomUUID();
      await seed(client, ws);
      const before = await diary(client);
      assert.equal(before.appointments.length, 2);
      assert.ok(before.notices.length >= 4);
      const start = performance.now();
      await migrate(url);
      const elapsedMs = Math.round(performance.now() - start);
      assert.deepEqual(await diary(client), before);
      const inherited = (
        await client.query(
          "SELECT g.reference,g.inherited,r.terms_recorded FROM appointment_agreements g JOIN patient_visit_rules r USING(workspace_id,reference) ORDER BY g.reference",
        )
      ).rows;
      assert.equal(inherited.length, 2);
      assert.ok(
        inherited.every(
          (x) => x.inherited === true && x.terms_recorded === false,
        ),
      );
      const reservations = (
        await client.query(
          "SELECT reference FROM practitioner_reservations ORDER BY reference",
        )
      ).rows;
      assert.deepEqual(reservations, [{ reference: "MB-LEGACY1" }]);
      await migrate(url);
      assert.deepEqual(await diary(client), before);
      assert.equal(
        (
          await client.query(
            "SELECT count(*)::int AS n FROM medbook_migrations",
          )
        ).rows[0].n,
        25,
      );
      process.env.MEDBOOK_CLINIC_DATABASE_URL = (await localDatabaseRoles(url)).clinic;
      for (const role of ["patient", "doctor", "admin"]) {
        const { token } = await newSession(client, { workspace_id: ws, account_id: role, role });
        const visits = await withClinicSession(token, () => visitsFor({
          workspace: ws,
          account: role,
          role,
          name: "Fictional " + role,
          demo: false,
        }));
        assert.deepEqual(
          visits
            .map((v) => [v.reference, v.status, v.payment, v.amount_cents])
            .sort(),
          [
            ["MB-LEGACY1", "confirmed", "due", 3500],
            ["MB-LEGACY2", "cancelled", "void", 3500],
          ],
        );
      }
      const record = {
        observedAt: new Date().toISOString(),
        tag,
        tagCommit: git("rev-parse", tag + "^{commit}").trim(),
        fromMigrations: 6,
        toMigrations: 25,
        upgradeMs: elapsedMs,
        confirmedAndCancelledVisits: 2,
        comparedNotificationRows: before.notices.length,
        roleViewsMatched: ["patient", "doctor", "admin"],
        historicalTermsMarkedInherited: true,
        onlyConfirmedVisitReserved: true,
        repeatMigrationChecked: true,
        fixture:
          "Two fictional pay-at-clinic visits on a new loopback database using the tagged SQL.",
      };
      const output =
        process.env.MEDBOOK_QA_OUTPUT || path.join(__dirname, "release");
      await fs.mkdir(output, { recursive: true });
      await fs.writeFile(
        path.join(output, "pilot-upgrade.json"),
        JSON.stringify(record, null, 2) + "\n",
      );
    } finally {
      await closePool();
      if (original === undefined) delete process.env.MEDBOOK_CLINIC_DATABASE_URL;
      else process.env.MEDBOOK_CLINIC_DATABASE_URL = original;
      if (client) await client.end();
      if (started) await pg.stop();
      const resolved = await fs.realpath(root);
      assert.equal(path.dirname(resolved), await fs.realpath(os.tmpdir()));
      assert.match(path.basename(resolved), /^medbook-upgrade-[a-zA-Z0-9]{6}$/);
      await fs.rm(resolved, {
        recursive: true,
        force: true,
        maxRetries: 10,
        retryDelay: 200,
      });
      // The embedded server's exit hook listens for PM2 messages. This test
      // has stopped its server and no longer needs to keep the runner IPC alive.
      process.channel?.unref();
    }
  },
);
