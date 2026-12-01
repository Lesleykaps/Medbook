import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import {
  mkdir,
  readFile,
  writeFile,
  access,
  mkdtemp,
  readdir,
  realpath,
  rm,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createServer } from "node:net";
import EmbeddedPostgres from "embedded-postgres";
import { migrate } from "./migrate.mjs";
import { parseEnv } from "node:util";
import { startBookingWorker } from "./booking-worker.mjs";
import { localDatabaseRoles } from "./local-database-roles.mjs";

const [mode, ...args] = process.argv.slice(2);
if (
  ![
    "dev",
    "start",
    "test",
    "test-discovery",
    "test-practice-ui",
    "test-billing-ui",
    "test-platform-ui",
    "test-onboarding",
    "test-patient-registration",
    "test-clinic-isolation",
    "test-request-booking",
    "test-release",
    "test-candidate",
    "review",
    "clinic-session",
  ].includes(mode)
)
  throw new Error("Expected a local server, review or test mode.");
const testing = mode === "test" || mode.startsWith("test-");
const clinicSession = mode === "clinic-session";
const reviewing = mode === "review" || clinicSession;
const sessionDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Africa/Harare",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
}).format(new Date());
const root = testing
  ? await mkdtemp(path.join(tmpdir(), "medbook-test-"))
  : clinicSession
    ? path.resolve(".medbook/clinic-sessions", sessionDay)
    : path.resolve(reviewing ? ".medbook/design-review" : ".medbook");
await mkdir(root, { recursive: true });
const keyFile = path.join(root, "local.key");
try {
  await writeFile(keyFile, randomBytes(24).toString("hex"), {
    flag: "wx",
    mode: 0o600,
  });
} catch (err) {
  if (err.code !== "EEXIST") throw err;
}
const password = await readFile(keyFile, "utf8");
const platformEnv = {
  MEDBOOK_PLATFORM_KEY: createHash("sha256").update("platform-factor:" + password).digest("hex"),
  MEDBOOK_PLATFORM_ENABLED: "1",
  MEDBOOK_EVIDENCE_SCANNER: "fixture",
};
const reviewEnv = {
  MEDBOOK_WAITLIST: "1",
  MEDBOOK_CHANNEL_CONSENT: "review",
  MEDBOOK_STAFF_MFA_KEY: createHash("sha256").update("staff-factors:"+password).digest("hex"),
  MEDBOOK_MOBILE_DELIVERY: "",
  MEDBOOK_CONSULTATION_LEDGER: "1",
  MEDBOOK_PRACTICE_REPORTS: "1",
  ...platformEnv,
  MEDBOOK_PROVIDER_SIGNUP: "1",
  MEDBOOK_PATIENT_SIGNUP: "1",
  MEDBOOK_PROVIDER_REVIEWER_EMAIL: "noor.platform@example.test",
  MEDBOOK_LOCAL_PREVIEW: "1",
  MEDBOOK_MANUAL_INVOICES: "1",
  MEDBOOK_BILLING_REHEARSAL: "1",
  MEDBOOK_EMAIL_MODE: "preview",
  MEDBOOK_ACCOUNT_MAIL: "preview",
  MEDBOOK_PATIENT_VERIFICATION: "required",
  MEDBOOK_WORKER_MODE: "local-preview",
  MEDBOOK_DIRECTORY_PUBLICATIONS: "review",
  RESEND_API_KEY: "",
  PAYNOW_MODE: "simulator",
  PAYNOW_INTEGRATION_ID: "",
  PAYNOW_INTEGRATION_KEY: "",
  PAYNOW_PUBLIC_BASE_URL: "",
};
const probe = createServer();
await new Promise((resolve, reject) =>
  probe.once("error", reject).listen(0, "127.0.0.1", resolve),
);
const port = probe.address().port;
await new Promise((resolve) => probe.close(resolve));
const dbDir = path.join(root, "postgres");
const db = new EmbeddedPostgres({
  databaseDir: dbDir,
  user: "medbook",
  password,
  port,
  persistent: true,
  autoRehydrateSymlinks: true,
  authMethod: "scram-sha-256",
  initdbFlags: ["--encoding=UTF8", "--locale=C"],
  // A Windows child I/O worker can retain the persistent review cluster's
  // shared memory after the preview closes, preventing its next startup.
  postgresFlags: ["-h", "127.0.0.1", ...(reviewing && process.platform === "win32" ? ["-c", "io_method=sync"] : [])],
  onLog: (message) => {
    if (process.env.MEDBOOK_DB_DEBUG === "1")
      console.log(String(message).trimEnd());
  },
  onError: (msg) => console.error(msg),
});
const initialized = await access(path.join(dbDir, "PG_VERSION")).then(
  () => true,
  () => false,
);
if (!initialized) {
  console.log("Initializing local PostgreSQL…");
  await db.initialise();
}
await db.start();
console.log("Local PostgreSQL is ready.");
let child;
let stopWorker;
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () => child?.kill(signal));
try {
  const url =
    "postgresql://medbook:" + password + "@127.0.0.1:" + port + "/postgres";
  await migrate(url);
  const roles = await localDatabaseRoles(url);
  const connections = {
    MEDBOOK_CLINIC_DATABASE_URL: roles.clinic,
    MEDBOOK_SERVICE_DATABASE_URL: roles.service,
    MEDBOOK_WORKER_DATABASE_URL: roles.worker,
  };
  if (reviewing) {
    const setup = spawn(
      process.execPath,
      ["--import", "tsx", "scripts/prepare-discovery-review.ts", root],
      {
        windowsHide: true,
        stdio: "inherit",
        env: {
          ...process.env,
          ...reviewEnv,
          DATABASE_URL: url,
          ...connections,
          MEDBOOK_FIXTURE_DATABASE_URL: url,
          MEDBOOK_FIXTURE_SETUP: clinicSession
            ? "clinic-session"
            : "discovery-review",
        },
      },
    );
    const code = await new Promise((resolve, reject) => {
      setup.once("error", reject);
      setup.once("exit", resolve);
    });
    if (code !== 0)
      throw new Error("Could not prepare the local clinic directory.");
  }
  if (reviewing) stopWorker = startBookingWorker(roles.worker, reviewEnv);
  if (!testing && !reviewing) {
    const localEnv = await readFile(".env.local", "utf8").catch((error) => {
      if (error.code !== "ENOENT") throw error;
      return "";
    });
    stopWorker = startBookingWorker(roles.worker, {
      ...parseEnv(localEnv),
      ...process.env,
      MEDBOOK_LOCAL_PREVIEW: "1",
    });
  }
  const command = testing
    ? [
        "--import",
        "tsx",
        "--test",
        ...(mode === "test" ? ["--test-concurrency=4"] : []),
        ...(mode === "test-candidate" ? ["docs/design/evidence/prd-candidate.cjs"] : mode === "test-clinic-isolation"
          ? ["tests/clinic-isolation.test.ts"]
          : mode === "test-practice-ui"
          ? ["docs/design/evidence/practice-journey.cjs"]
          : mode === "test-billing-ui"
            ? ["docs/design/evidence/billing-journey.cjs"]
          : mode === "test-request-booking"
            ? ["docs/design/evidence/request-booking.cjs"]
          : mode === "test-onboarding"
            ? ["docs/design/evidence/provider-onboarding.cjs"]
          : mode === "test-patient-registration"
            ? ["docs/design/evidence/patient-registration.cjs"]
          : mode === "test-platform-ui"
            ? ["docs/design/evidence/governance-journey.cjs"]
          : mode === "test-release"
            ? ["docs/design/evidence/release-drill.cjs"]
          : mode === "test-discovery"
            ? [
                "tests/published-routes.test.mjs",
                "tests/patient-routes.test.mjs",
              ]
            : (await readdir("tests"))
                .filter((file) => file.endsWith(".test.ts"))
                .map((file) => path.join("tests", file))),
      ]
    : [
        "node_modules/next/dist/bin/next",
        reviewing ? "start" : mode,
        ...(mode === "dev" ? ["--webpack"] : []),
        "--hostname",
        "127.0.0.1",
        ...args,
      ];
  child = spawn(process.execPath, command, {
    stdio: "inherit",
    windowsHide: true,
    env: {
      ...Object.fromEntries(
        Object.entries(process.env).filter(
          ([name]) =>
            !testing || !/^(PAYNOW_|RESEND_|TWILIO_|MEDBOOK_EMAIL_|MEDBOOK_MOBILE_)/i.test(name),
        ),
      ),
      ...(reviewing && reviewEnv),
      ...(mode === "test-request-booking" && { ...reviewEnv, MEDBOOK_TEST_REQUEST_BOOKING: "isolated" }),
      ...(mode === "test-onboarding" && { ...reviewEnv, MEDBOOK_TEST_ONBOARDING: "isolated", MEDBOOK_ACCOUNT_PREVIEW_DIR: path.join(root, "account-mail") }),
      ...(mode === "test-candidate" && { ...reviewEnv, MEDBOOK_TEST_CANDIDATE:"isolated" }),
      ...(mode === "test-patient-registration" && { ...reviewEnv, MEDBOOK_TEST_PATIENT_REGISTRATION: "isolated", MEDBOOK_ACCOUNT_PREVIEW_DIR: path.join(root, "account-mail") }),
      ...(mode === "test-discovery" && { MEDBOOK_TEST_DISCOVERY: "isolated" }),
      ...((mode === "test-practice-ui" || mode === "test-billing-ui" || mode === "test-platform-ui" || mode === "test-release") && {
        MEDBOOK_TEST_PRACTICE: "isolated",
        MEDBOOK_ACCOUNT_MAIL: "preview",
        MEDBOOK_EMAIL_MODE: "preview",
        MEDBOOK_PATIENT_VERIFICATION: "required",
        MEDBOOK_WORKER_MODE: "local-preview",
        PAYNOW_MODE: "simulator",
        PAYNOW_INTEGRATION_ID: "",
        PAYNOW_INTEGRATION_KEY: "",
        RESEND_API_KEY: "",
      }),
      ...(mode === "test-billing-ui" && { MEDBOOK_TEST_BILLING: "isolated", MEDBOOK_BILLING_REHEARSAL:"1", MEDBOOK_MANUAL_INVOICES:"1" }),
      ...(mode === "test" && { ...platformEnv, MEDBOOK_TEST_PLATFORM: "isolated" }),
      ...(mode === "test-platform-ui" && { ...platformEnv, MEDBOOK_TEST_PLATFORM: "isolated", MEDBOOK_DIRECTORY_PUBLICATIONS: "review", MEDBOOK_MANUAL_INVOICES:"1", MEDBOOK_BILLING_REHEARSAL:"1" }),
      ...(mode === "test-release" && { ...platformEnv, MEDBOOK_TEST_RELEASE: "isolated", MEDBOOK_DIRECTORY_PUBLICATIONS: "review", MEDBOOK_MANUAL_INVOICES:"1", MEDBOOK_BILLING_REHEARSAL:"1" }),
      ...connections,
      DATABASE_URL: testing ? url : roles.clinic,
      MEDBOOK_FIXTURE_DATABASE_URL: testing ? url : "",
      MEDBOOK_LOCAL_PREVIEW: "1",
      NEXT_TELEMETRY_DISABLED: "1",
    },
  });
  process.exitCode = await new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("exit", (code, signal) => resolve(code ?? (signal ? 0 : 1)));
  });
} finally {
  await stopWorker?.();
  await db.stop();
  if (testing) {
    // Windows can hold the cluster directory briefly after postgres exits.
    const target = await realpath(root);
    if (
      path.dirname(target) !== (await realpath(tmpdir())) ||
      !/^medbook-test-[a-zA-Z0-9]{6}$/.test(path.basename(target))
    )
      throw new Error("Unexpected temporary test directory.");
    await rm(target, {
      recursive: true,
      force: true,
      maxRetries: 12,
      retryDelay: 150,
    });
  }
}
