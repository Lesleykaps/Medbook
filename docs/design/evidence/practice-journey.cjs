// Run with node scripts/local.mjs test-practice-ui after a local build.
const assert = require("node:assert/strict"),
  test = require("node:test"),
  { randomUUID } = require("node:crypto"),
  fs = require("node:fs"),
  path = require("node:path");
const { once } = require("node:events"),
  { createServer } = require("node:http"),
  next = require("next");
const {
    db,
    transaction,
    closePool,
  } = require("../../../lib/booking/database.ts"),
  { provisionClinic } = require("../../../lib/booking/provision.ts");
const {
    activateAccount,
    endSession,
  } = require("../../../lib/booking/identity.ts"),
  { book } = require("../../../lib/booking/store.ts");
const { chromium } = require(
  process.env.MEDBOOK_AUDIT_PLAYWRIGHT ||
    path.resolve(".medbook/browser-tools/node_modules/playwright-core"),
);
test("practice membership, calendar, export and scheduling through four browser accounts", async (t) => {
  assert.equal(process.env.MEDBOOK_TEST_PRACTICE, "isolated");
  assert.equal(new URL(process.env.DATABASE_URL).hostname, "127.0.0.1");
  const ws = randomUUID(),
    pass = "Fictional practice " + randomUUID(),
    checks = [];
  const config = structuredClone(
    require("../../../scripts/pilot-clinic.example.json"),
  );
  config.workspace = ws;
  config.ownerAccountId = "coordinator";
  config.members = config.members.map((m) => ({
    ...m,
    email: m.id + "." + ws + "@example.test",
  }));
  const invites = await transaction((c) => provisionClinic(c, config));
  for (const i of invites) {
    const ss = await activateAccount(i.code, pass);
    assert.ok(ss);
    await endSession(ss.token);
  }
  await db().query(
    "UPDATE pilot_logins SET email_verified_at=now() WHERE workspace_id=$1 AND account_id=\'patient\'",
    [ws],
  );
  const {
    rows: [slot],
  } = await db().query(
    "SELECT s.id,s.starts_at,p.slug FROM practice_slot_options s JOIN doctor_profiles p ON (p.workspace_id,p.doctor_id)=(s.workspace_id,s.doctor_id) WHERE s.workspace_id=$1 AND s.offered AND s.free AND s.starts_at>now()+interval '1 day' ORDER BY s.starts_at LIMIT 1",
    [ws],
  );
  const ref = await book(
      {
        workspace: ws,
        account: "patient",
        name: "Pilot Patient",
        role: "patient",
        demo: false,
      },
      slot.id,
      slot.slug,
    ),
    day = slot.starts_at.toISOString().slice(0, 10);
  const app = next({ dev: false });
  await app.prepare();
  const server = createServer(app.getRequestHandler());
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const origin = "http://127.0.0.1:" + server.address().port;
  const browser = await chromium.launch({ channel: "chrome" });
  t.after(async () => {
    await browser.close();
    await new Promise((done) => server.close(done));
    await app.close();
    await closePool();
  });
  async function page() {
    const c = await browser.newContext({
      viewport: { width: 1280, height: 900 },
      timezoneId: "Africa/Harare",
      locale: "en-GB",
    });
    await c.route("**/*", (r) =>
      new URL(r.request().url()).origin === origin ? r.continue() : r.abort(),
    );
    return c.newPage();
  }
  async function sign(p, role, target) {
    await p.goto(origin + target);
    await p
      .getByLabel("Email address")
      .fill(config.members.find((m) => m.role === role).email);
    await p.getByLabel("Password", { exact: true }).fill(pass);
    await p.getByRole("button", { name: "Sign in", exact: true }).click();
    await p.waitForURL((u) => u.pathname !== "/access");
  }
  const owner = await page(),
    doctor = await page(),
    patient = await page(),
    desk = await page();
  const entry = "/practice/calendar?branch=pilot-clinic&view=day&date=" + day;
  for (const [p, role] of [
    [owner, "admin"],
    [doctor, "doctor"],
  ]) {
    await sign(p, role, entry);
    const landed = new URL(p.url());
    assert.equal(landed.searchParams.get("branch"), "pilot-clinic");
    assert.equal(landed.searchParams.get("date"), day);
    assert.equal(landed.searchParams.get("view"), "day");
    await p
      .getByRole("heading", { name: "Practice calendar", exact: true })
      .waitFor();
    await p
      .getByRole("link", { name: new RegExp(ref) })
      .first()
      .click();
    await p
      .locator("#appointment-details")
      .getByText(ref, { exact: true })
      .first()
      .waitFor();
  }
  await sign(patient, "patient", "/appointments/" + ref);
  await patient
    .locator(".pf-record")
    .getByText("Due at clinic", { exact: true })
    .first()
    .waitFor();
  checks.push(
    "The owner, practitioner and patient opened the same booking through the calendar and patient receipt.",
  );
  await owner.goto(origin + "/practice/staff");
  const invite = owner.locator("#invite-staff form");
  await invite.getByLabel("Full name").fill("Test Receptionist");
  await invite.getByLabel("Staff email").fill("desk." + ws + "@example.test");
  await invite.getByRole("button", { name: "Create invitation" }).click();
  const privateCode = invite.getByLabel(/Private invitation code/);
  await privateCode.waitFor();
  const code = await privateCode.inputValue();
  assert.equal(code.length, 64);
  await invite.getByLabel("Full name").fill("Next member");
  await privateCode.waitFor({ state: "hidden" });
  await desk.goto(
    origin + "/access/activate?next=" + encodeURIComponent(entry),
  );
  await desk.locator('input[name="invite"]').fill(code);
  await desk.locator('input[name="password"]').fill(pass);
  await desk.locator('button[type="submit"]').click();
  await desk.waitForURL((u) => u.pathname === "/practice/calendar");
  await desk
    .getByRole("link", { name: new RegExp(ref) })
    .first()
    .click();
  await desk.getByRole("heading", { name: "Pilot Patient" }).waitFor();
  checks.push(
    "A branch receptionist activated a private invitation and opened the same appointment. Editing the next invitation concealed the previous code.",
  );
  await owner.goto(origin + entry);
  const popup = owner.waitForEvent("popup");
  await owner.getByRole("button", { name: "Print day" }).click();
  const printable = await popup;
  await printable
    .getByRole("heading", { name: "Daily appointment diary" })
    .waitFor();
  const printed = await printable.locator("main").innerText();
  assert.ok(printed.includes(ref) && !printed.includes("Pilot Patient"));
  await printable.close();
  const exportRequest = (p, format) =>
    p.request.post(origin + "/practice/calendar/export", {
      headers: { origin },
      form: { date: day, branch: "pilot-clinic", format },
    });
  const csv = await exportRequest(owner, "csv");
  assert.equal(csv.status(), 200);
  assert.match(csv.headers()["cache-control"], /no-store/);
  const contents = await csv.text();
  assert.ok(
    contents.includes(ref) &&
      !contents.includes("Pilot Patient") &&
      !contents.includes("3500"),
  );
  assert.equal((await exportRequest(patient, "csv")).status(), 403);
  checks.push(
    "Audited print and CSV used the same four fields and omitted the patient name and fee. The patient could not export the diary.",
  );
  await owner.goto(origin + "/practice/settings");
  await owner.getByText("Add a branch", { exact: true }).click();
  const branch = owner
    .locator("form")
    .filter({ has: owner.getByRole("button", { name: "Create branch" }) });
  await branch.getByLabel("Branch name").fill("Training branch");
  await branch.getByLabel("City", { exact: true }).fill("Harare");
  await branch.getByLabel("Reason for change").selectOption("setup");
  await branch.getByRole("button", { name: "Create branch" }).click();
  await owner.getByText("Branch settings saved.").waitFor();
  await owner
    .getByRole("combobox", { name: "Branch", exact: true })
    .selectOption({ label: "Training branch" });
  await owner.getByRole("button", { name: "Open settings" }).click();
  await owner.getByRole("heading", { name: "Training branch" }).waitFor();
  await owner.getByText("Add branch service", { exact: true }).click();
  const service = owner
    .locator("form")
    .filter({
      has: owner.getByRole("button", { name: "Add service", exact: true }),
    });
  await service.getByLabel("Service name").fill("Review consultation");
  await service.getByLabel("Fee (USD)").fill("48.50");
  await service.getByLabel("Visit duration").fill("45");
  await service.getByLabel("Buffer after").fill("15");
  await service.getByLabel("Reason for change").selectOption("setup");
  await service.getByRole("button", { name: "Add service" }).click();
  await owner
    .getByText("Review consultation", { exact: true })
    .first()
    .waitFor();
  await owner.getByRole("link", { name: "Manage hours" }).click();
  const timing = owner
    .locator("form")
    .filter({
      has: owner.getByRole("button", { name: "Publish special hours" }),
    });
  await timing.getByLabel("Exception date").fill(day);
  await timing.getByLabel("Opens").fill("13:00");
  await timing.getByLabel("Closes").fill("16:00");
  await timing.getByRole("button", { name: "Publish special hours" }).click();
  await owner
    .getByText(/13:00–16:00/)
    .first()
    .waitFor();
  const {
    rows: [offering],
  } = await db().query(
    "SELECT p.slug FROM doctor_profiles p JOIN visit_types v ON (v.workspace_id,v.id)=(p.workspace_id,p.visit_type_id) WHERE p.workspace_id=$1 AND v.name='Review consultation'",
    [ws],
  );
  await patient.goto(origin + "/doctors/" + offering.slug + "/book");
  await patient.getByRole("heading", { name: "Book an appointment" }).waitFor();
  await patient.getByRole("radio", { name: "13:00", exact: true }).check();
  await patient.getByRole("button", { name: "Review appointment" }).click();
  await patient.getByRole("button", { name: "Confirm appointment" }).click();
  await patient.waitForURL(
    (u) => u.pathname === "/appointments" && u.searchParams.has("ref"),
  );
  const newRef = new URL(patient.url()).searchParams.get("ref");
  assert.ok(newRef.startsWith("MB-"));
  await patient.goto(origin + "/appointments/" + newRef);
  const receipt = patient.locator(".pf-record");
  await receipt.getByText("Ref. " + newRef, { exact: true }).waitFor();
  await receipt.getByText("US$48.50", { exact: true }).first().waitFor();
  for (const [p, to] of [
    [doctor, "/doctor/schedule"],
    [owner, "/admin/appointments"],
  ]) {
    await p.goto(origin + to + "?ref=" + newRef);
    const details = p.locator("#appointment-details");
    await details.getByText(newRef, { exact: true }).first().waitFor();
    await details.getByText("US$48.50", { exact: true }).first().waitFor();
  }
  checks.push(
    "The manager created a branch, added a US$48.50 service and published special hours. The patient booked at 13:00 and both staff dashboards showed the same new fee.",
  );
  await owner.goto(origin + "/practice/staff");
  await owner.getByText("Manage Test Receptionist", { exact: true }).click();
  const revoke = owner
    .locator("form")
    .filter({
      has: owner.getByRole("button", { name: "Revoke access", exact: true }),
    })
    .first();
  await revoke.getByLabel("Reason for change").selectOption("permissions");
  await revoke.locator("input[type=checkbox]").check();
  await revoke.getByRole("button", { name: "Revoke access" }).click();
  await owner.getByText("Revoked", { exact: true }).waitFor();
  await desk.goto(origin + entry);
  await desk.getByRole("button", { name: "Sign in", exact: true }).waitFor();
  assert.equal(new URL(desk.url()).pathname, "/access");
  checks.push(
    "Revocation ended the receptionist’s existing session and their next calendar request required sign-in.",
  );
  const events = (
    await db().query("SELECT event FROM practice_audit WHERE workspace_id=$1", [
      ws,
    ])
  ).rows.map((r) => r.event);
  for (const e of [
    "staff_invited",
    "access_revoked",
    "diary_print",
    "diary_csv",
    "branch_created",
    "service_added",
    "exception_hours_updated",
  ])
    assert.ok(events.includes(e), e);
  fs.writeFileSync(
    path.join(process.env.MEDBOOK_QA_OUTPUT || path.join(__dirname, "practice"), "journey.json"),
    JSON.stringify({ checks, auditedEvents: events.sort() }, null, 2) + "\n",
  );
});
