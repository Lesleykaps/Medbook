const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { execFileSync } = require("node:child_process");
const git = (...args) =>
  execFileSync("git", args, { encoding: "utf8", windowsHide: true });
const logs = path.resolve(".medbook/front-door");
const readLog = (name) =>
  fs.readFile(path.join(logs, "release-3d-" + name), "utf8");
async function main() {
  const files = git(
    "ls-files",
    "--cached",
    "--others",
    "--exclude-standard",
    "-z",
    "--",
    "app/",
    "components/",
    "db/",
    "lib/",
    "public/",
    "scripts/",
    "package*.json",
    "next.config.*",
    "tsconfig.json",
    "postcss.config.*",
    "tailwind.config.*",
    "vercel.json",
  )
    .split("\0")
    .filter(Boolean)
    .sort();
  const hash = createHash("sha256");
  for (const file of files) {
    const data = await fs.readFile(file);
    hash.update(file + "\0" + data.length + "\0");
    hash.update(data);
  }
  const suites = {};
  for (const [name, log] of Object.entries({
    databaseAndApplication: "optimized-core",
    publicHomepage: "candidate-public",
    discoveryAndPatientRoutes: "candidate-discovery",
    practice: "candidate-practice",
    billing: "candidate-billing",
    platform: "candidate-platform",
    loadAndRestore: "candidate-drill",
    taggedPilotUpgrade: "candidate-upgrade",
  })) {
    const content = await readLog(log + ".log");
    const count = Number(content.match(/\bpass (\d+)/u)?.[1]);
    assert.ok(
      count > 0 && /\bfail 0\b/.test(content) && /\bskipped 0\b/.test(content),
      name,
    );
    suites[name] = count;
  }
  const audits = await Promise.all(
    ["npm-audit", "after-audit"].map(
      async (name) =>
        JSON.parse(await readLog(name + ".json")).metadata.vulnerabilities,
    ),
  );
  const summaries = [];
  for (const source of ["first-drill", "optimized-first-drill"]) {
    const result = JSON.parse(await readLog(source + ".json"));
    summaries.push({
      observedAt: result.observedAt,
      scenario: "36 reads per route, empty patient diaries",
      directoryP95Ms: result.reads["/doctors"].p95Ms,
      appointmentsP95Ms: result.reads["/appointments"].p95Ms,
      bookingP95Ms: result.writes.p95Ms,
    });
  }
  const record = {
    capturedAt: new Date().toISOString(),
    branch: git("branch", "--show-current").trim(),
    baseCommit: git("rev-parse", "HEAD").trim(),
    candidate: "local uncommitted working tree",
    buildId: (await fs.readFile(".next/BUILD_ID", "utf8")).trim(),
    runtimeFiles: files.length,
    runtimeFilesSha256: hash.digest("hex"),
    fingerprint:
      "Sorted project-relative path, NUL, byte length, NUL and raw file bytes for app, components, db, lib, public, scripts, manifests and build configuration; excludes local credentials and screenshots.",
    node: process.version,
    suites,
    automatedTestsPassed: Object.values(suites).reduce((a, b) => a + b, 0),
    runtimeDependencyAudit: { before: audits[0], after: audits[1] },
    earlierLoadObservations: summaries,
  };
  await fs.writeFile(
    path.join(__dirname, "release", "candidate.json"),
    JSON.stringify(record, null, 2) + "\n",
  );
  console.log(
    "Recorded",
    record.automatedTestsPassed,
    "passing tests and",
    record.runtimeFiles,
    "runtime files.",
  );
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
