import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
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

const [mode, ...args] = process.argv.slice(2);
if (!["dev", "start", "test"].includes(mode))
  throw new Error("Expected dev, start or test.");
const testing = mode === "test";
const root = testing
  ? await mkdtemp(path.join(tmpdir(), "medbook-test-"))
  : path.resolve(".medbook");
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
  postgresFlags: ["-h", "127.0.0.1"],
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
  if (!testing) {
    const localEnv = await readFile(".env.local", "utf8").catch((error) => {
      if (error.code !== "ENOENT") throw error;
      return "";
    });
    stopWorker = startBookingWorker(url, {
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
        ...(await readdir("tests"))
          .filter((file) => file.endsWith(".test.ts"))
          .map((file) => path.join("tests", file)),
      ]
    : [
        "node_modules/next/dist/bin/next",
        mode,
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
            !testing || !/^(PAYNOW_|RESEND_|MEDBOOK_EMAIL_)/i.test(name),
        ),
      ),
      DATABASE_URL: url,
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
    if (path.dirname(target) !== (await realpath(tmpdir())) ||
        !/^medbook-test-[a-zA-Z0-9]{6}$/.test(path.basename(target)))
      throw new Error("Unexpected temporary test directory.");
    await rm(target, { recursive: true, force: true, maxRetries: 12, retryDelay: 150 });
  }
}
