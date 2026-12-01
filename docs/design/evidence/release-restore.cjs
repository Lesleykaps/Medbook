const assert = require("node:assert/strict");
const { promisify } = require("node:util");
const { execFile } = require("node:child_process");
const { createHash, randomBytes } = require("node:crypto");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const net = require("node:net");
const pg = require("pg");
const run = promisify(execFile);
const { db, closePool } = require("../../../lib/booking/database.ts");
const { book, visitsFor } = require("../../../lib/booking/store.ts");

async function snapshot(client) {
  const tables = {};
  const identifiers = await client.query(
    "SELECT tablename AS name FROM pg_tables WHERE schemaname='public' ORDER BY tablename",
  );
  for (const { name } of identifiers.rows) {
    assert.match(name, /^[a-z][a-z0-9_]*$/);
    const rows = await client.query(
      "SELECT to_jsonb(t)::text AS data FROM public." +
        name +
        ' t ORDER BY (to_jsonb(t)::text) COLLATE "C"',
    );
    const hash = createHash("sha256");
    for (const { data } of rows.rows) hash.update(JSON.stringify(data) + "\n");
    tables[name] = { rows: rows.rowCount, hash: hash.digest("hex") };
  }
  const sequences = (
    await client.query(
      "SELECT sequencename,last_value FROM pg_sequences WHERE schemaname='public' ORDER BY sequencename",
    )
  ).rows;
  const constraints = (
    await client.query(
      "SELECT conrelid::regclass::text AS relation,conname,pg_get_constraintdef(oid,true) AS definition,convalidated FROM pg_constraint WHERE connamespace='public'::regnamespace ORDER BY relation,conname",
    )
  ).rows;
  return { tables, sequences, constraints };
}

async function rehearsalRecords(workspace) {
  const { enroll } = require("../../../lib/billing/subscriptions.ts");
  const {
    requestInvoice,
    submitProof,
  } = require("../../../lib/billing/ledger.ts");
  const {
    saveVerification,
    reviewVerification,
    verificationDetail,
  } = require("../../../lib/platform/verification.ts");
  const { fixtureEvidenceText } = require("../../../lib/platform/evidence.ts");
  const identity = require("../../../lib/platform/identity.ts");
  const { randomUUID } = require("node:crypto");
  const owner = {
    workspace,
    role: "admin",
    account: "coordinator",
    name: "Fictional coordinator",
    demo: false,
  };
  await enroll(owner, "Fictional recovery practice");
  const invoice = await requestInvoice(owner, "clinic-1", randomUUID());
  await submitProof(
    owner,
    invoice,
    "bank",
    { reference: "FICTIONAL-RESTORE-060", amount: "60.00", currency: "USD" },
    randomUUID(),
  );
  const email = "restore-" + randomUUID() + "@example.test",
    password = randomBytes(32).toString("hex"),
    secret = identity.generateTotpSecret();
  await identity.provisionOperator({
    name: "Fictional restore reviewer",
    email,
    password,
    totpSecret: secret,
    recoveryCodes: identity.newRecoveryCodes(),
    grants: [{ role: "verification", workspace }],
  });
  const challenge = await identity.startOperatorLogin(email, password);
  const token = await identity.completeOperatorLogin(
    challenge,
    identity.currentTotp(secret),
  );
  const operator = await identity.operatorForToken(token);
  assert.ok(operator);
  const text = fixtureEvidenceText("FICTIONAL-RESTORE-101");
  const submission = await saveVerification(owner, {
    kind: "facility",
    clinicId: "pilot-clinic",
    regulator: "Fictional register",
    registration: "FICTIONAL-RESTORE-101",
    scope: "Fictional clinic",
    submit: true,
    file: {
      name: "registry.txt",
      type: "text/plain",
      bytes: Buffer.from(text),
    },
  });
  await reviewVerification(operator, submission.id, {
    version: submission.version,
    decision: "claim",
    reason: "assigned_review",
  });
  const detail = await verificationDetail(operator, submission.id);
  return {
    caseId: submission.id,
    evidenceId: detail.evidence[0].id,
    token,
    text,
  };
}
async function restoreDrill({
  source,
  subjects,
  reference,
  extraSlot,
  reviewWorkspace,
}) {
  assert.equal(process.env.MEDBOOK_TEST_RELEASE, "isolated");
  assert.equal(source.hostname, "127.0.0.1");
  const tmp = await fs.realpath(os.tmpdir());
  const dataDir = await fs.realpath(
    (await db().query("SHOW data_directory")).rows[0].data_directory,
  );
  const clusterRoot = path.dirname(dataDir);
  assert.equal(path.dirname(clusterRoot), tmp);
  assert.match(path.basename(clusterRoot), /^medbook-test-[a-zA-Z0-9]{6}$/);
  const { default: EmbeddedPostgres } = await import("embedded-postgres");
  const { migrate } = await import("../../../scripts/migrate.mjs");
  const { localDatabaseRoles } = await import("../../../scripts/local-database-roles.mjs");
  const { withClinicSession } = require("../../../lib/booking/clinic-database.ts");
  const { newSession } = require("../../../lib/booking/identity.ts");
  const root = await fs.mkdtemp(path.join(tmp, "medbook-recovery-"));
  const archive = path.join(root, "fictional.backup");
  const binary = (name) =>
    path.join(
      process.env.MEDBOOK_PG_BIN || "",
      name + (process.platform === "win32" ? ".exe" : ""),
    );
  const execute = (command, args, password) =>
    run(binary(command), args, {
      windowsHide: true,
      timeout: 120000,
      env: { ...process.env, PGPASSWORD: password, PGSSLMODE: "disable" },
    });
  const portProbe = net.createServer();
  await new Promise((resolve, reject) =>
    portProbe.once("error", reject).listen(0, "127.0.0.1", resolve),
  );
  const port = portProbe.address().port;
  await new Promise((resolve) => portProbe.close(resolve));
  const password = randomBytes(24).toString("hex");
  const target = new URL(
    "postgresql://medbook:" + password + "@127.0.0.1:" + port + "/postgres",
  );
  assert.notEqual(target.port, source.port);
  const recovered = new EmbeddedPostgres({
    databaseDir: path.join(root, "pgdata"),
    user: "medbook",
    password,
    port,
    persistent: true,
    autoRehydrateSymlinks: true,
    authMethod: "scram-sha-256",
    initdbFlags: ["--encoding=UTF8", "--locale=C"],
    postgresFlags: ["-h", "127.0.0.1"],
    onLog: () => {},
    onError: () => {},
  });
  let started = false,
    targetClient;
  try {
    const version = (await execute("pg_dump", ["--version"], "")).stdout.trim();
    const record = await rehearsalRecords(reviewWorkspace);
    const before = await snapshot(db());
    const startDump = performance.now();
    await execute(
      "pg_dump",
      [
        "--host",
        "127.0.0.1",
        "--port",
        source.port,
        "--username",
        "medbook",
        "--dbname",
        "postgres",
        "--format=custom",
        "--no-owner",
        "--file",
        archive,
      ],
      source.password,
    );
    const dumpMs = Math.round(performance.now() - startDump),
      bytes = (await fs.stat(archive)).size;
    assert.ok(bytes > 0);
    const laterRef = await book(subjects.patient, extraSlot.id, extraSlot.slug);
    assert.ok(laterRef && laterRef !== reference);
    const recoveryStart = performance.now();
    await recovered.initialise();
    await recovered.start();
    started = true;
    const recoveredRoles = await localDatabaseRoles(target.href);
    await execute(
      "pg_restore",
      [
        "--host",
        "127.0.0.1",
        "--port",
        String(port),
        "--username",
        "medbook",
        "--dbname",
        "postgres",
        "--no-owner",
        "--exit-on-error",
        "--single-transaction",
        archive,
      ],
      password,
    );
    await migrate(target.href);
    targetClient = new pg.Client({ connectionString: target.href });
    await targetClient.connect();
    const after = await snapshot(targetClient);
    assert.deepEqual(
      after,
      before,
      "All restored table contents, sequences and constraints must match the recovery point",
    );
    const missing = await targetClient.query(
      "SELECT reference FROM appointments WHERE reference=$1",
      [laterRef],
    );
    assert.equal(missing.rowCount, 0);
    assert.equal(
      (
        await db().query(
          "SELECT reference FROM appointments WHERE reference=$1",
          [laterRef],
        )
      ).rowCount,
      1,
    );
    await closePool();
    const originalClinic = process.env.MEDBOOK_CLINIC_DATABASE_URL;
    const originalService = process.env.MEDBOOK_SERVICE_DATABASE_URL;
    process.env.MEDBOOK_CLINIC_DATABASE_URL = recoveredRoles.clinic;
    process.env.MEDBOOK_SERVICE_DATABASE_URL = recoveredRoles.service;
    try {
      const { operatorForToken } = require("../../../lib/platform/identity.ts");
      const {
        issueEvidenceTicket,
        readEvidenceTicket,
      } = require("../../../lib/platform/evidence.ts");
      const reviewer = await operatorForToken(record.token);
      const ticket = await issueEvidenceTicket(
        reviewer,
        record.caseId,
        record.evidenceId,
      );
      const extracted = await readEvidenceTicket(
        reviewer,
        ticket,
        record.caseId,
      );
      assert.equal(extracted.bytes.toString("utf8"), record.text);
      for (const actor of Object.values(subjects)) {
        const { token } = await newSession(targetClient, { workspace_id: actor.workspace, account_id: actor.account, role: actor.role });
        const [visit] = await withClinicSession(token, () => visitsFor(actor, reference));
        assert.equal(visit?.reference, reference);
        assert.equal(visit.status, "confirmed");
        assert.equal(visit.payment, "due");
        assert.equal(visit.amount_cents, 3500);
      }
    } finally {
      await closePool();
      process.env.MEDBOOK_CLINIC_DATABASE_URL = originalClinic;
      process.env.MEDBOOK_SERVICE_DATABASE_URL = originalService;
    }
    const count = (key) => before.tables[key].rows;
    return {
      version,
      format: "PostgreSQL custom archive",
      separatePostgresCluster: true,
      dumpMs,
      archiveBytes: bytes,
      recoveryThroughRoleReadMs: Math.round(performance.now() - recoveryStart),
      tablesCompared: Object.keys(before.tables).length,
      nonemptyTables: Object.values(before.tables).filter((t) => t.rows > 0)
        .length,
      sequencesCompared: before.sequences.length,
      constraintsCompared: before.constraints.length,
      migrations: count("medbook_migrations"),
      restoredAppointments: count("appointments"),
      restoredPayments: count("payments"),
      restoredNotices: count("appointment_notifications"),
      restoredInvoices: count("billing_invoices"),
      restoredProofs: count("billing_proofs"),
      restoredAudits: count("platform_audit_events"),
      authorizedEvidenceReadWithSeparateKey: true,
      patientDoctorAdminReadSameVisit: true,
      postSnapshotBookingAbsentFromRecoveredCopy: true,
    };
  } finally {
    if (targetClient) await targetClient.end();
    if (started) await recovered.stop();
    const absolute = await fs.realpath(root);
    assert.equal(path.dirname(absolute), tmp);
    assert.match(path.basename(absolute), /^medbook-recovery-[a-zA-Z0-9]{6}$/);
    await fs.rm(absolute, {
      recursive: true,
      force: true,
      maxRetries: 12,
      retryDelay: 150,
    });
  }
}
module.exports = { restoreDrill };
