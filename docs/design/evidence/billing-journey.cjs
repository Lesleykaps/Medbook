// Run after the local build with node scripts/local.mjs test-billing-ui.
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { once } = require("node:events");
const fs = require("node:fs/promises");
const { createServer } = require("node:http");
const path = require("node:path");
const test = require("node:test");
const next = require("next");
const { db, transaction, closePool } = require("../../../lib/booking/database.ts");
const { provisionClinic } = require("../../../lib/booking/provision.ts");
const { activateAccount, endSession } = require("../../../lib/booking/identity.ts");
const { book } = require("../../../lib/booking/store.ts");
const { chromium } = require(
  process.env.MEDBOOK_AUDIT_PLAYWRIGHT ||
    path.resolve(".medbook/browser-tools/node_modules/playwright-core"),
);
const billingPath = "/practice/billing";
const financePath = "/finance/subscriptions";

async function makeClinic(name, includeStaff = false) {
  const config = structuredClone(require("../../../scripts/pilot-clinic.example.json"));
  config.workspace = randomUUID();
  config.clinic = name;
  config.ownerAccountId = "coordinator";
  if (includeStaff) {
    config.members.push(
      { id: "manager", role: "admin", name: "Fictional Practice Manager" },
      { id: "desk", role: "receptionist", name: "Fictional Receptionist" },
    );
  }
  const password = "Fictional review " + randomUUID();
  for (const member of config.members) {
    member.email = member.id + "." + config.workspace + "@example.test";
  }
  const invites = await transaction((client) => provisionClinic(client, config));
  for (const invite of invites) {
    const session = await activateAccount(invite.code, password);
    assert.ok(session, "Fictional account activation");
    await endSession(session.token);
  }
  await db().query(
    "UPDATE pilot_logins SET email_verified_at=now() WHERE workspace_id=$1 AND account_id='patient'",
    [config.workspace],
  );
  return { ...config, password };
}

async function existingAppointment(clinic) {
  const { rows: [slot] } = await db().query(
    `SELECT s.id,s.starts_at,p.slug FROM practice_slot_options s
       JOIN doctor_profiles p ON (p.workspace_id,p.doctor_id)=(s.workspace_id,s.doctor_id)
      WHERE s.workspace_id=$1 AND s.offered AND s.free AND s.starts_at>now()+interval '2 days'
      ORDER BY s.starts_at LIMIT 1`,
    [clinic.workspace],
  );
  assert.ok(slot);
  const reference = await book({
    workspace: clinic.workspace, account: "patient", name: "Pilot Patient", role: "patient", demo: false,
  }, slot.id, slot.slug);
  assert.ok(reference);
  const day = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Harare", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(slot.starts_at);
  return { reference, day };
}

async function localApp(t) {
  const server = createServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const port = server.address().port;
  const origin = "http://127.0.0.1:" + port;
  const app = next({ dev: false, hostname: "127.0.0.1", port });
  let browser;
  t.after(async () => {
    try {
      await browser?.close();
    } finally {
      await new Promise((done) => server.close(done));
      await app.close();
      await closePool();
    }
  });
  await app.prepare();
  server.on("request", app.getRequestHandler());
  browser = await chromium.launch({ channel: "chrome" });
  async function newPage() {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 900 }, locale: "en-GB", timezoneId: "Africa/Harare",
    });
    await context.route("**/*", (request) =>
      new URL(request.request().url()).origin === origin ? request.continue() : request.abort(),
    );
    return context.newPage();
  }
  async function signIn(clinic, account, destination = "/access") {
    const page = await newPage();
    await page.goto(origin + destination);
    const member = clinic.members.find((person) => person.id === account);
    assert.ok(member);
    await page.getByLabel("Email address").fill(member.email);
    await page.getByLabel("Password", { exact: true }).fill(clinic.password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await page.waitForURL((url) => url.pathname !== "/access");
    return page;
  }
  return { origin, newPage, signIn };
}

async function checkAppointmentAccess(origin, owner, practitioner, patient, appointment) {
  const { reference, day } = appointment;
  await practitioner.goto(origin + "/doctor/schedule?ref=" + reference);
  const doctorPanel = practitioner.locator("#appointment-details");
  await doctorPanel.getByText(reference, { exact: true }).first().waitFor();
  await doctorPanel.getByText("Due at clinic", { exact: true }).first().waitFor();

  const csv = await owner.request.post(origin + "/practice/calendar/export", {
    headers: { origin }, form: { date: day, branch: "pilot-clinic", format: "csv" },
  });
  assert.equal(csv.status(), 200);
  assert.match(csv.headers()["content-type"], /^text\/csv/i);
  assert.match(csv.headers()["cache-control"], /no-store/);
  const exported = await csv.text();
  assert.ok(exported.includes(reference));
  assert.ok(!exported.includes("Pilot Patient"));

  await patient.goto(origin + "/appointments/" + reference);
  const visit = patient.locator(".pf-record");
  await visit.getByText("Ref. " + reference, { exact: true }).waitFor();
  await visit.getByText("Due at clinic", { exact: true }).first().waitFor();
  await visit.getByRole("button", { name: "Cancel appointment", exact: true }).click();
  await patient.getByRole("button", { name: "Confirm cancellation", exact: true }).click();
  await visit.getByText("Cancelled", { exact: true }).first().waitFor();
  await practitioner.reload();
  await doctorPanel.getByText("Cancelled", { exact: true }).first().waitFor();
}

async function waitForRow(sql, values, accept, label) {
  const deadline = Date.now() + 12000;
  do {
    const { rows } = await db().query(sql, values);
    if (accept(rows[0])) return rows[0];
    await new Promise((resolve) => setTimeout(resolve, 100));
  } while (Date.now() < deadline);
  assert.fail(label);
}

async function formWithButton(page, button) {
  const control = page.getByRole("button", { name: button, exact: true, includeHidden: true });
  await control.first().waitFor({ state: "attached" });
  const disclosure = control.first().locator("xpath=ancestor::details[not(@open)][1]");
  if (await disclosure.count()) await disclosure.locator(":scope > summary").click();
  await control.first().waitFor();
  return page.locator("form").filter({ has: control }).first();
}

async function acknowledgeRequired(form) {
  for (const box of await form.locator('input[type="checkbox"][required]').all()) {
    await box.check();
  }
}

async function submitProof(page, path, origin, reference) {
  await page.goto(origin + path);
  const form = await formWithButton(page, "Submit payment details");
  await form.getByLabel("Amount sent", { exact: true }).fill("60.00");
  await form.getByLabel(/^Currency sent/).selectOption("USD");
  await form.getByLabel(/^Payment method/).selectOption("bank");
  await form.getByLabel("Payment reference", { exact: true }).fill(reference);
  await acknowledgeRequired(form);
  await form.getByRole("button", { name: "Submit payment details", exact: true }).click();
}

async function fillStatement(page, origin, reference, amount, currency, method = "bank") {
  await page.goto(origin + financePath);
  await page.getByRole("heading", { name: "Payment reconciliation", exact: true }).waitFor();
  const form = await formWithButton(page, "Verify payment");
  await form.getByLabel(/^Statement source/).selectOption(method);
  await form.getByLabel("Statement reference", { exact: true }).fill(reference);
  await form.getByLabel("Statement amount", { exact: true }).fill(amount);
  await form.getByLabel(/^Statement currency/).selectOption(currency);
  await acknowledgeRequired(form);
  return form.getByRole("button", { name: "Verify payment", exact: true });
}

async function checkDenied(page, url, forbidden) {
  const response = await page.goto(url);
  assert.ok(response && response.status() < 500, "Billing denial must respond");
  const visible = await page.locator("body").innerText();
  for (const value of forbidden) {
    assert.ok(!visible.includes(value), "A restricted billing value was visible");
  }
  assert.ok(
    new URL(page.url()).pathname !== new URL(url).pathname ||
      [401, 403, 404].includes(response.status()) ||
      /access|permission|unavailable|not found|could not be found|restricted/i.test(visible),
    "Restricted billing page needs an explicit access outcome",
  );
}

async function secondPractitioner(owner, harness, clinic) {
  await owner.goto(harness.origin + "/practice/staff");
  const invite = owner.locator("#invite-staff form");
  const email = "second-clinician." + clinic.workspace + "@example.test";
  await invite.getByLabel("Full name").fill("Fictional Second Clinician");
  await invite.getByLabel("Staff email").fill(email);
  await invite.getByLabel(/^Role/).selectOption("doctor");
  await invite.getByLabel("Discipline").fill("General practice");
  await invite.getByRole("button", { name: "Create invitation", exact: true }).click();
  const value = invite.getByLabel(/Private invitation code/);
  await value.waitFor();
  const clinician = await harness.newPage();
  await clinician.goto(harness.origin + "/access/activate");
  await clinician.locator('input[name="invite"]').fill(await value.inputValue());
  await clinician.locator('input[name="password"]').fill(clinic.password);
  await clinician.locator('button[type="submit"]').click();
  await clinician.waitForURL((url) => url.pathname === "/doctor/schedule");
  await clinician.context().close();
}

test("a practice receives a verified subscription receipt and retains its existing visit after expiry", async (t) => {
  assert.equal(process.env.MEDBOOK_TEST_BILLING, "isolated");
  assert.equal(new URL(process.env.DATABASE_URL).hostname, "127.0.0.1");
  assert.equal(process.env.MEDBOOK_MANUAL_INVOICES, "1");
  const harness = await localApp(t);
  const { origin, signIn } = harness;
  const clinic = await makeClinic("Fictional Clover Rooms", true);
  const independent = await makeClinic("Fictional Reconciliation Office");
  const appointment = await existingAppointment(clinic);
  await db().query(
    "INSERT INTO billing_reviewers(reviewer_workspace,reviewer_account,workspace_id) VALUES ($1,'coordinator',$2)",
    [independent.workspace, clinic.workspace],
  );
  const checks = [];
  const billingName = "Fictional Clover Practice Accounts";
  const owner = await signIn(clinic, "coordinator", billingPath);
  await owner.getByRole("heading", { name: "Subscription and billing", exact: true }).waitFor();
  assert.equal(new URL(owner.url()).pathname, billingPath);
  const begin = await formWithButton(owner, "Start Clinic trial");
  await begin.getByLabel("Practice billing name", { exact: true }).fill(billingName);
  await acknowledgeRequired(begin);
  await begin.getByRole("button", { name: "Start Clinic trial", exact: true }).click();
  const status = "SELECT status FROM billing_subscription_access WHERE workspace_id=$1";
  await waitForRow(status, [clinic.workspace], (row) => row?.status === "trial", "Start Clinic trial");

  const issue = await formWithButton(owner, "Request invoice");
  await issue.getByLabel(/^Plan for invoice/).selectOption("clinic-1");
  await acknowledgeRequired(issue);
  await issue.getByRole("button", { name: "Request invoice", exact: true }).click();
  const invoice = await waitForRow(
    "SELECT number,status,total_cents,request_key FROM billing_invoices WHERE workspace_id=$1",
    [clinic.workspace], (row) => row?.number, "Issue subscription invoice",
  );
  assert.equal(invoice.total_cents, 6000);
  const invoicePath = billingPath + "/invoices/" + invoice.number;
  const receiptPath = invoicePath + "/receipt";
  const repeatedInvoice = await owner.request.post(origin + "/api/billing/checkout", {
    headers: { origin }, data: { plan_version: "clinic-1", request_key: invoice.request_key },
  });
  assert.equal(repeatedInvoice.status(), 200);
  assert.match(repeatedInvoice.headers()["cache-control"], /no-store/);
  assert.deepEqual(await repeatedInvoice.json(), { number: invoice.number, url: invoicePath });
  // An issued invoice can open directly or through its link in the owner's history.
  const navigated = await owner.waitForURL((url) => url.pathname === invoicePath, { timeout: 1500 })
    .then(() => true, () => false);
  if (!navigated) await owner.locator('a[href="' + invoicePath + '"]').first().click();
  await owner.getByRole("heading", { name: "Subscription invoice", exact: true }).waitFor();
  assert.ok((await owner.locator("main").innerText()).includes(invoice.number));
  assert.ok((await owner.locator("main").innerText()).includes(billingName));
  checks.push("The signed-in practice owner started a Clinic trial and requested a US$60 invoice from its stored plan version.");

  const [practitioner, patient, receptionist, manager] = await Promise.all([
    signIn(clinic, "clinician"), signIn(clinic, "patient"), signIn(clinic, "desk"),
    signIn(clinic, "manager"),
  ]);
  const reviewer = await signIn(independent, "coordinator", financePath);
  const visitor = await harness.newPage();
  await visitor.goto(origin + invoicePath);
  assert.equal(new URL(visitor.url()).pathname, "/access");
  const subscriptionAPI = origin + "/api/billing/subscription";
  assert.equal((await visitor.request.get(subscriptionAPI)).status(), 401);
  for (const account of [patient, practitioner, receptionist, manager]) {
    const result = await account.request.get(subscriptionAPI);
    assert.equal(result.status(), 403);
    assert.match(result.headers()["cache-control"], /no-store/);
  }
  await Promise.all([practitioner, patient, receptionist, manager, reviewer].map((page) =>
    checkDenied(page, origin + invoicePath, [invoice.number, "Submit payment details"])));
  await checkDenied(owner, origin + financePath, ["Verify payment"]);
  const noReceipt = async () => assert.equal((await db().query(
    "SELECT number FROM billing_receipts WHERE workspace_id=$1 AND invoice_number=$2",
    [clinic.workspace, invoice.number],
  )).rowCount, 0);
  const countProofs = "SELECT COUNT(*)::int AS n FROM billing_proofs WHERE invoice_number=$1";
  for (const [index, amount, currency, method] of [
    [1, "59.00", "USD", "bank"], [2, "60.00", "ZWG", "bank"], [3, "60.00", "USD", "mobile"],
  ]) {
    const reference = "FIXTURE-PROOF-" + index + "-" + randomUUID().slice(0, 8).toUpperCase();
    await submitProof(owner, invoicePath, origin, reference);
    await waitForRow(countProofs, [invoice.number], (row) => row?.n === index, "Owner submitted the manual proof");
    await noReceipt();
    const verify = await fillStatement(reviewer, origin, reference, amount, currency, method);
    await verify.click();
    await waitForRow(
      "SELECT COUNT(*)::int AS n FROM billing_proofs WHERE invoice_number=$1 AND status='exception'",
      [invoice.number], (row) => row?.n === index, "Record statement mismatch",
    );
    await noReceipt();
    assert.equal((await db().query(status, [clinic.workspace])).rows[0].status, "trial");
    await owner.goto(origin + invoicePath);
    await owner.getByText("Needs correction", { exact: true }).first().waitFor();
    assert.equal(await owner.getByRole("link", { name: "View receipt", exact: true }).count(), 0);
    await owner.goto(origin + receiptPath);
    await owner.getByRole("heading", { name: "Page not found", exact: true }).waitFor();
  }
  checks.push("A short payment, a ZWG statement against a USD invoice and a mobile statement against a bank transfer each produced a reconciliation exception. The trial stayed active without a receipt.");

  const paidRef = "FIXTURE-MATCH-" + randomUUID().slice(0, 8).toUpperCase();
  await submitProof(owner, invoicePath, origin, paidRef);
  await waitForRow(countProofs, [invoice.number], (row) => row?.n === 4, "Submit matching proof");
  await noReceipt();
  await owner.goto(origin + invoicePath);
  await owner.getByText("Awaiting verification", { exact: true }).first().waitFor();
  const secondReviewerSession = await signIn(independent, "coordinator", financePath);
  const bothForms = await Promise.all([reviewer, secondReviewerSession].map((page) =>
    fillStatement(page, origin, paidRef, "60.00", "USD")));
  await Promise.all(bothForms.map((button) => button.click()));
  const receipt = await waitForRow(
    "SELECT number FROM billing_receipts WHERE workspace_id=$1 AND invoice_number=$2",
    [clinic.workspace, invoice.number], (row) => row?.number, "Issue a verified subscription receipt",
  );
  await waitForRow(status, [clinic.workspace], (row) => row?.status === "active", "Activate paid Clinic term");
  await owner.goto(origin + invoicePath);
  await owner.getByRole("link", { name: "View receipt", exact: true }).first().click();
  await owner.getByRole("heading", { name: "Payment receipt", exact: true }).waitFor();
  const receiptText = await owner.locator("main").innerText();
  for (const value of [invoice.number, receipt.number, paidRef, billingName]) assert.ok(receiptText.includes(value));
  assert.ok(!receiptText.includes(appointment.reference) && !receiptText.includes("Pilot Patient"));
  const receiptCount = (await db().query("SELECT number FROM billing_receipts WHERE invoice_number=$1", [invoice.number])).rowCount;
  assert.equal(receiptCount, 1);
  const { rows: statements } = await db().query(
    `SELECT c.observed_cents,c.observed_currency,c.observed_method,c.outcome FROM billing_checks c
      JOIN billing_proofs p ON p.id=c.proof_id WHERE p.workspace_id=$1 AND p.invoice_number=$2
      AND c.reviewer_workspace=$3 AND c.reviewer_account='coordinator' ORDER BY c.id`,
    [clinic.workspace, invoice.number, independent.workspace],
  );
  assert.deepEqual(statements, [
    { observed_cents: 5900, observed_currency: "USD", observed_method: "bank", outcome: "statement_mismatch" },
    { observed_cents: 6000, observed_currency: "ZWG", observed_method: "bank", outcome: "statement_mismatch" },
    { observed_cents: 6000, observed_currency: "USD", observed_method: "mobile", outcome: "statement_mismatch" },
    { observed_cents: 6000, observed_currency: "USD", observed_method: "bank", outcome: "verified" },
  ]);
  await checkDenied(patient, origin + receiptPath, [invoice.number, receipt.number, paidRef]);
  const outsider = await makeClinic("Fictional Separate Practice");
  const outsideOwner = await signIn(outsider, "coordinator");
  await checkDenied(outsideOwner, origin + invoicePath, [invoice.number, receipt.number, paidRef]);
  await checkDenied(outsideOwner, origin + receiptPath, [invoice.number, receipt.number, paidRef]);
  await owner.goto(origin + billingPath);
  await owner.getByText("Active", { exact: true }).first().waitFor();
  const ownerBilling = await owner.request.get(subscriptionAPI);
  assert.equal(ownerBilling.status(), 200);
  assert.match(ownerBilling.headers()["cache-control"], /no-store/);
  assert.equal((await ownerBilling.json()).subscription.status, "active");
  const separateBilling = await outsideOwner.request.get(subscriptionAPI);
  assert.equal(separateBilling.status(), 200);
  assert.equal((await separateBilling.json()).subscription, null);
  checks.push("Two reviewer sessions submitted the same matched bank statement. The owner could open one verified receipt with the external reference and the Clinic subscription became active.");
  checks.push("Guest, patient, practitioner, receptionist, ordinary manager and another practice owner could not open the private invoice. The practice owner could not verify its own transfer.");

  await secondPractitioner(owner, harness, clinic);
  await owner.goto(origin + billingPath);
  await owner.getByText("Move to Basic", { exact: true }).first().click();
  const downgrade = await formWithButton(owner, "Switch to Basic at period end");
  await downgrade.locator('input[name="confirm"]').check();
  await downgrade.getByRole("button", { name: "Switch to Basic at period end", exact: true }).click();
  await waitForRow(
    "SELECT next_plan_version FROM practice_subscriptions WHERE workspace_id=$1",
    [clinic.workspace], (row) => row?.next_plan_version === "basic-1", "Record change to Basic at the end of the term",
  );
  const countSeats = async () => (await db().query(
    `SELECT count(*)::int AS n FROM accounts a JOIN pilot_logins l ON (l.workspace_id,l.account_id)=(a.workspace_id,a.id)
      WHERE a.workspace_id=$1 AND a.role='doctor' AND a.disabled_at IS NULL AND l.password_hash IS NOT NULL`,
    [clinic.workspace],
  )).rows[0].n;
  assert.equal(await countSeats(), 2);
  // Put the stored period boundary in the past without replacing the scheduled plan.
  await db().query(
    `UPDATE practice_subscriptions SET period_start=now()-interval '32 days',
       period_end=now()-interval '1 hour',next_start=now()-interval '1 hour' WHERE workspace_id=$1`,
    [clinic.workspace],
  );
  const effectivePlan = await db().query("SELECT status,code,seat_limit FROM billing_subscription_access WHERE workspace_id=$1", [clinic.workspace]);
  assert.deepEqual(effectivePlan.rows[0], {status: "active", code: "basic", seat_limit: 1});
  assert.equal(await countSeats(), 2);
  await owner.goto(origin + "/practice/staff");
  await owner.getByText("Fictional Second Clinician", { exact: true }).first().waitFor();
  await owner.getByText(/plan includes 1 practitioner seat/i).first().waitFor();
  assert.equal(await owner.locator('#invite-staff option[value="doctor"]').count(), 0);
  checks.push("With two practitioners, the owner acknowledged the lower seat limit and scheduled Basic. At the period boundary both accounts stayed active and the staff screen prevented a third practitioner invitation.");

  // Rehearse an independent non-renewal on the same sample, using the real server clock and stored period rules.
  for (const [days, expected, visible] of [[1, "past_due", "Past due"], [4, "grace", "Grace period"], [10, "expired", "Expired"]]) {
    await db().query(
      `UPDATE practice_subscriptions SET plan_version='clinic-1',period_start=now()-interval '50 days',
       period_end=now()-make_interval(days=>$2::int),term_kind='active',next_plan_version=NULL,next_start=NULL,next_end=NULL WHERE workspace_id=$1`,
      [clinic.workspace, days],
    );
    assert.equal((await db().query(status, [clinic.workspace])).rows[0].status, expected);
    await owner.goto(origin + billingPath);
    await owner.getByText(visible, { exact: true }).first().waitFor();
  }
  await owner.goto(origin + "/practice/settings");
  await owner.getByText(/subscription is expired/i).first().waitFor();
  assert.equal(await owner.getByRole("button", { name: "Create branch", exact: true }).count(), 0);
  await checkAppointmentAccess(origin, owner, practitioner, patient, appointment);
  assert.equal(await countSeats(), 2);
  await owner.goto(origin + receiptPath);
  await owner.getByRole("heading", { name: "Payment receipt", exact: true }).waitFor();
  assert.ok((await owner.locator("main").innerText()).includes(receipt.number));
  const visit = (await db().query(
    `SELECT a.status,p.status AS payment,p.amount_cents FROM appointments a JOIN payments p
       ON (p.workspace_id,p.reference)=(a.workspace_id,a.reference) WHERE a.workspace_id=$1 AND a.reference=$2`,
    [clinic.workspace, appointment.reference],
  )).rows[0];
  assert.deepEqual(visit, { status: "cancelled", payment: "void", amount_cents: 3500 });
  checks.push("Beyond the subscription grace window, staff could read and export the existing diary and the patient could cancel the saved visit. Its US$35 consultation payment became void, and the owner's subscription receipt remained available.");
  await fs.writeFile(path.join(process.env.MEDBOOK_QA_OUTPUT || path.join(__dirname, "billing"), "journey.json"), JSON.stringify({
    environment: "Disposable loopback PostgreSQL with fictional sign-ins and a local Chromium browser",
    settlement: "Manual entry of fictional bank and mobile-money statement rows.",
    clock: "The paid term start and end were positioned around the real clock to exercise time boundaries on disposable records.",
    invoiceTotalCents: invoice.total_cents,
    independentStatementChecks: statements,
    verifiedReceiptCount: receiptCount,
    retainedPractitionerAccounts: await countSeats(),
    finalConsultation: visit,
    checks,
  }, null, 2) + "\n");
});
