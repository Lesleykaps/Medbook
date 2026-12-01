// Run with node scripts/local.mjs test-platform-ui against an optimized build.
const assert = require("node:assert/strict");
const test = require("node:test");
const { randomUUID } = require("node:crypto");
const { once } = require("node:events");
const { createServer } = require("node:http");
const next = require("next");
const {
  transaction,
  db,
  closePool,
} = require("../../../lib/booking/database.ts");
const { provisionClinic } = require("../../../lib/booking/provision.ts");
const {
  activateAccount,
  endSession,
} = require("../../../lib/booking/identity.ts");
const { book } = require("../../../lib/booking/store.ts");
const {
  provisionOperator,
  generateTotpSecret,
  newRecoveryCodes,
} = require("../../../lib/platform/identity.ts");
const { fixtureEvidenceText } = require("../../../lib/platform/evidence.ts");
const { enroll } = require("../../../lib/billing/subscriptions.ts");
const {
  requestInvoice,
  submitProof,
} = require("../../../lib/billing/ledger.ts");
const {
  newPage,
  open,
  clinicSignIn,
  startOperatorSignIn,
  finishOperatorSignIn,
  operatorSignIn,
  writeResult,
  chromium,
} = require("./governance-browser.cjs");
const { scan } = require("./governance.cjs");

async function serve(t) {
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
  return {
    origin,
    page: () =>
      newPage(browser, origin, { viewport: { width: 1280, height: 900 } }),
  };
}

async function makeClinic(label) {
  const clinic = structuredClone(
    require("../../../scripts/pilot-clinic.example.json"),
  );
  clinic.workspace = randomUUID();
  clinic.clinic = label;
  clinic.ownerAccountId = "coordinator";
  clinic.doctor.slug = "fic-clinician";
  clinic.members.find((p) => p.role === "doctor").name =
    "Dr. Fictional Credential";
  clinic.members.find((p) => p.role === "patient").name =
    "Fictional Existing Patient";
  for (const person of clinic.members)
    person.email = person.id + "." + clinic.workspace + "@example.test";
  clinic.password = "Fictional access " + randomUUID();
  const invitations = await transaction((c) => provisionClinic(c, clinic));
  for (const ticket of invitations) {
    const session = await activateAccount(ticket.code, clinic.password);
    assert.ok(session, "Activate local clinic account");
    await endSession(session.token);
  }
  await db().query(
    "UPDATE pilot_logins SET email_verified_at=now() WHERE workspace_id=$1 AND account_id='patient'",
    [clinic.workspace],
  );
  return clinic;
}

async function operator(workspace, roles) {
  const who = {
    name: "Fictional " + roles[0] + " operator",
    email: randomUUID() + "@example.test",
    password: "Local rehearsal " + randomUUID(),
    totpSecret: generateTotpSecret(),
    recoveryCodes: newRecoveryCodes(),
    grants: roles.map((role) => ({ role, workspace })),
  };
  who.id = await provisionOperator(who);
  return who;
}

async function reserveVisit(clinic) {
  const {
    rows: [slot],
  } = await db().query(
    "SELECT s.id,p.slug FROM practice_slot_options s JOIN doctor_profiles p " +
      "ON (p.workspace_id,p.doctor_id)=(s.workspace_id,s.doctor_id) " +
      "WHERE s.workspace_id=$1 AND s.offered AND s.free AND s.starts_at>now()+interval '2 days' ORDER BY s.starts_at LIMIT 1",
    [clinic.workspace],
  );
  assert.ok(slot);
  const person = clinic.members.find((p) => p.id === "patient");
  const ref = await book(
    {
      workspace: clinic.workspace,
      account: person.id,
      name: person.name,
      role: person.role,
      demo: false,
    },
    slot.id,
    slot.slug,
  );
  assert.ok(ref);
  return ref;
}

async function rowAfter(sql, inputs, accept, description) {
  const until = Date.now() + 10000;
  do {
    const {
      rows: [record],
    } = await db().query(sql, inputs);
    if (accept(record)) return record;
    await new Promise((done) => setTimeout(done, 100));
  } while (Date.now() < until);
  assert.fail(description);
}

const today = (offset) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Harare",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(Date.now() + 86400000 * offset));

async function restricted(page, origin, route, sensitiveText) {
  const response = await open(page, origin, route);
  const rendered = await page.locator("body").innerText();
  assert.ok(
    !rendered.includes(sensitiveText),
    "Restricted content on " + route,
  );
  assert.ok(
    response.status() >= 400 ||
      new URL(page.url()).pathname === "/platform/access" ||
      /permission|access is restricted|access required|access denied|not assigned|not available|restricted|not found/i.test(
        rendered,
      ),
  );
}

async function verifyPublic(page, origin, clinic, profilePath, visible) {
  await open(page, origin, "/find-care");
  const name = clinic.members.find((p) => p.role === "doctor").name;
  assert.equal(
    (await page.locator("main").innerText()).includes(name),
    visible,
  );
  if (profilePath) {
    await open(page, origin, profilePath);
    assert.equal(
      (await page.locator("main").innerText()).includes(name),
      visible,
    );
  }
}

async function reveal(control) {
  const disclosure = control.locator("xpath=ancestor::details[not(@open)][1]");
  if (await disclosure.count())
    await disclosure.locator(":scope > summary").click();
  await control.waitFor();
}

async function recordByState(clinic, kind, state) {
  return rowAfter(
    "SELECT * FROM platform_case_register WHERE workspace_id=$1 AND kind=$2",
    [clinic.workspace, kind],
    (record) => record?.status === state,
    "Expected the " + kind + " case to reach " + state,
  );
}

async function submitApplication(
  page,
  origin,
  clinic,
  kind,
  reference,
  contents,
  existingId,
) {
  await open(
    page,
    origin,
    "/practice/verification" + (existingId ? "?case=" + existingId : ""),
  );
  if (!existingId) {
    const subject = page.getByLabel(/^Credential subject/);
    await reveal(subject);
    const value = await subject.locator("option").evaluateAll(
      (options, needle) =>
        options.find((option) => {
          try {
            return JSON.parse(option.value)[0] === needle;
          } catch {
            return false;
          }
        })?.value,
      kind,
    );
    assert.ok(value, kind + " subject choice");
    await subject.selectOption(value);
  }
  if (!existingId && kind === "facility") {
    await page.getByRole("button", { name: "Save draft", exact: true }).click();
    const draft = await recordByState(clinic, kind, "draft");
    assert.equal(draft.registration, "");
    await open(page, origin, "/practice/verification");
    await page
      .locator('a[href="/practice/verification?case=' + draft.id + '"]')
      .first()
      .click();
    await page.waitForURL((url) => url.searchParams.get("case") === draft.id);
    const draftForm = page.locator("form").filter({
      has: page.locator('input[name="caseId"][value="' + draft.id + '"]'),
    });
    await draftForm
      .locator('input[name="version"][value="' + draft.version + '"]')
      .waitFor({ state: "attached" });
  }
  const form = page
    .getByLabel("Registration number", { exact: true })
    .locator("xpath=ancestor::form");
  await form
    .getByLabel("Regulator", { exact: true })
    .fill("Fictional Registry Office");
  await form.getByLabel("Registration number", { exact: true }).fill(reference);
  await form
    .getByLabel("Scope of practice or facility services")
    .fill(
      existingId
        ? "Fictional general consultations and follow-up appointments"
        : "Fictional general consultation service",
    );
  await form.getByLabel("Evidence file").setInputFiles({
    name: "fictional-registry.txt",
    mimeType: "text/plain",
    buffer: Buffer.from(contents),
  });
  const invalidFields = await form.evaluate((node) =>
    [...node.elements]
      .filter((el) => el.willValidate && !el.validity.valid)
      .map((el) => el.name),
  );
  assert.deepEqual(
    invalidFields,
    [],
    "Required credential fields before submission",
  );
  const [result] = await Promise.all([
    page.waitForResponse(
      (res) =>
        res.request().method() === "POST" &&
        new URL(res.url()).pathname === "/practice/verification",
    ),
    form
      .getByRole("button", { name: "Submit for review", exact: true })
      .click(),
  ]);
  assert.equal(result.status(), 200, "Credential form submission");
  if (contents.startsWith("MedBook fictional registry extract")) {
    try {
      await recordByState(clinic, kind, "submitted");
    } catch (error) {
      const visible = await page
        .locator(".gov-error,.gov-notice[role=status]")
        .allTextContents();
      const stored = await db().query(
        "SELECT state,version FROM platform_verification_cases WHERE workspace_id=$1 AND kind=$2",
        [clinic.workspace, kind],
      );
      assert.fail(
        "Expected submitted " +
          kind +
          " after form response; " +
          JSON.stringify({ visible, stored: stored.rows }),
      );
    }
  }
}

async function decision(page, origin, casePath, action) {
  await open(page, origin, casePath);
  const config = {
    claim: ["Claim case", "assigned_review"],
    approve: ["Approve credential", "registry_confirmed"],
    request_information: ["Request information", "missing_record"],
    suspend: ["Suspend credential", "registration_on_hold"],
    reinstate: ["Reinstate credential", "registry_restored"],
  }[action];
  const button = page
    .getByRole("button", { name: config[0], exact: true, includeHidden: true })
    .first();
  await reveal(button);
  const form = button.locator("xpath=ancestor::form");
  const reason = form.getByLabel(/^Reason/);
  if (await reason.count()) await reason.selectOption(config[1]);
  if (["approve", "reinstate"].includes(action)) {
    await form
      .getByLabel("Registry reference", { exact: true })
      .fill("FICTIONAL-INDEPENDENT-208");
    await form
      .getByLabel("Registry check date", { exact: true })
      .fill(today(0));
    await form.getByLabel("Valid through", { exact: true }).fill(today(90));
  }
  for (const box of await form
    .locator('input[type="checkbox"][required]')
    .all())
    await box.check();
  await button.click();
}

async function successfulRole(page, origin, account) {
  await operatorSignIn(page, origin, account, account.password);
  await open(page, origin, "/platform");
  assert.equal(new URL(page.url()).pathname, "/platform");
}

async function evidenceRecord(page, origin, casePath, contents, unauthorized) {
  const path = casePath + "/evidence";
  const request = page
    .getByRole("button", { name: "Open evidence", exact: true })
    .first();
  await reveal(request);
  const form = request.locator("xpath=ancestor::form");
  const evidence = await form.locator('input[name="evidence"]').inputValue();
  const response = page.context().waitForEvent("response", {
    predicate: (res) =>
      res.request().method() === "GET" && new URL(res.url()).pathname === path,
    timeout: 20000,
  });
  await request.click();
  const realView = await response;
  assert.equal(realView.status(), 200);
  assert.equal(await realView.text(), contents);
  assert.match(realView.headers()["content-security-policy"], /sandbox/);

  // A second independently issued ticket checks scoped access and single use.
  const second = await page.request.post(origin + path, {
    headers: { origin },
    form: { evidence },
    maxRedirects: 0,
  });
  assert.equal(second.status(), 303);
  const url = new URL(second.headers().location, origin);
  assert.equal(url.origin, origin);
  assert.equal(url.pathname, path);
  assert.ok(url.searchParams.has("ticket"));
  const denied = await unauthorized.request.get(url.href, { maxRedirects: 0 });
  assert.ok([302, 303, 307, 308, 401, 403, 404].includes(denied.status()));
  const read = await page.request.get(url.href, { maxRedirects: 0 });
  assert.equal(read.status(), 200);
  assert.match(read.headers()["content-type"], /^text\/plain/);
  assert.match(read.headers()["cache-control"], /no-store/);
  assert.match(read.headers()["x-content-type-options"], /nosniff/);
  assert.equal(await read.text(), contents);
  const replay = await page.request.get(url.href, { maxRedirects: 0 });
  assert.ok(
    [403, 404, 410].includes(replay.status()),
    "A consumed viewer ticket could be read twice",
  );
}

async function paymentReconciliation({
  origin,
  app,
  clinic,
  office,
  owner,
  checks,
}) {
  const accountant = await operator(clinic.workspace, ["finance"]);
  await transaction(async (c) => {
    await c.query(
      "INSERT INTO billing_reviewers(reviewer_workspace,reviewer_account,workspace_id) VALUES ($1,'coordinator',$2)",
      [office.workspace, clinic.workspace],
    );
    await c.query(
      "INSERT INTO platform_finance_links(operator_id,reviewer_workspace,reviewer_account) VALUES ($1,$2,'coordinator')",
      [accountant.id, office.workspace],
    );
  });
  const ownerIdentity = {
    workspace: clinic.workspace,
    role: "admin",
    account: "coordinator",
    name: clinic.members.find((m) => m.id === "coordinator").name,
    demo: false,
  };
  const statement = {
    reference: "FICTIONAL-OPS-060",
    amount: "60.00",
    currency: "USD",
  };
  await enroll(ownerIdentity, clinic.clinic);
  const invoice = await requestInvoice(ownerIdentity, "clinic-1", randomUUID());
  await submitProof(ownerIdentity, invoice, "bank", statement, randomUUID());
  const finance = await app.page(),
    legacy = await app.page();
  await Promise.all([
    successfulRole(finance, origin, accountant),
    clinicSignIn(
      legacy,
      origin,
      office.members.find((m) => m.id === "coordinator"),
      office.password,
      "/finance/subscriptions",
    ),
  ]);
  await open(legacy, origin, "/finance/subscriptions");
  assert.equal(new URL(legacy.url()).pathname, "/platform/access");
  await open(finance, origin, "/platform/subscriptions");
  const input = finance.locator('input[name="reference"]');
  await reveal(input.first());
  const form = input.first().locator("xpath=ancestor::form");
  await form.locator('select[name="method"]').selectOption("bank");
  await form.locator('input[name="reference"]').fill(statement.reference);
  await form.locator('input[name="amount"]').fill(statement.amount);
  await form
    .locator('select[name="currency"]')
    .selectOption(statement.currency);
  for (const check of await form
    .locator('input[type="checkbox"][required]')
    .all())
    await check.check();
  await form.getByRole("button", { name: /verify|reconcile|confirm/i }).click();
  const receipt = await rowAfter(
    "SELECT number,amount_cents FROM billing_receipts WHERE workspace_id=$1 AND invoice_number=$2",
    [clinic.workspace, invoice],
    (r) => r?.amount_cents === 6000,
    "Operator settlement created the matching receipt",
  );
  await open(
    owner,
    origin,
    "/practice/billing/invoices/" + invoice + "/receipt",
  );
  await owner.getByText(receipt.number, { exact: true }).waitFor();
  checks.push(
    "The previous clinic finance sign-in led to the operator challenge. The independently assigned finance operator verified the fictional USD 60.00 statement, and the owner opened the resulting subscription receipt.",
  );
}

async function publicInformation({
  origin,
  app,
  clinic,
  author,
  visitor,
  clinicPath,
  checks,
  stateScreens,
}) {
  const independent = await operator(clinic.workspace, ["operations"]);
  const editor = await app.page();
  await successfulRole(editor, origin, independent);
  const answer =
    "At this fictional clinic, check in at the north reception desk.";
  await open(author, origin, "/platform/content");
  const form = author
    .locator("form")
    .filter({ has: author.locator('textarea[name="answer"]') });
  await form.locator('select[name="clinic"]').selectOption("pilot-clinic");
  await form.locator('select[name="topic"]').selectOption("arrival");
  await form.locator('textarea[name="answer"]').fill(answer);
  await form.getByRole("button").last().click();
  const draft = await rowAfter(
    "SELECT id,state FROM platform_faq_revisions WHERE workspace_id=$1",
    [clinic.workspace],
    (record) => record?.state === "submitted",
    "FAQ submitted",
  );
  await open(visitor, origin, clinicPath);
  assert.equal(
    (await visitor.locator("main").textContent()).includes(answer),
    false,
  );
  await open(author, origin, "/platform/content");
  assert.equal(
    await author
      .locator("form")
      .filter({
        has: author.locator('input[name="id"][value="' + draft.id + '"]'),
      })
      .count(),
    0,
  );
  await open(editor, origin, "/platform/content");
  const publish = editor.locator("form").filter({
    has: editor.locator('input[name="id"][value="' + draft.id + '"]'),
  });
  await publish.getByLabel(/^Decision/).selectOption("publish");
  const button = publish.getByRole("button", { includeHidden: true }).last();
  await reveal(button);
  for (const box of await publish
    .locator('input[type="checkbox"][required]')
    .all())
    await box.check();
  await button.click();
  await rowAfter(
    "SELECT state FROM platform_faq_revisions WHERE id=$1",
    [draft.id],
    (r) => r?.state === "published",
    "Second operator published FAQ",
  );
  await open(visitor, origin, clinicPath);
  const approved = visitor.getByText(answer, { exact: true });
  await reveal(approved);
  await scan(visitor, "approved-clinic-information", stateScreens);
  checks.push(
    "An operations user drafted clinic arrival information. A second assigned operator approved it before it appeared on the public clinic page.",
  );
}

async function supportAndAudit({
  origin,
  patient,
  support,
  auditor,
  auditAccount,
  clinic,
  checks,
  reference,
}) {
  await open(patient, origin, "/account/support");
  const report = patient
    .getByRole("button", { name: "Submit report", exact: true })
    .locator("xpath=ancestor::form");
  await report
    .locator('select[name="topic"]')
    .selectOption("clinical_complaint");
  await report
    .getByRole("button", { name: "Submit report", exact: true })
    .click();
  const issue = await rowAfter(
    "SELECT id,state FROM platform_support_cases WHERE workspace_id=$1",
    [clinic.workspace],
    (record) => record?.state === "open",
    "Patient report submitted",
  );
  await open(support, origin, "/platform/support");
  const publicRef = "SUP-" + issue.id.substring(0, 8).toUpperCase();
  await support.getByText(publicRef).first().waitFor();
  const queueText = await support.locator("main").innerText();
  assert.ok(!queueText.includes(reference));
  assert.ok(
    !queueText.includes(clinic.members.find((p) => p.id === "patient").name),
  );
  for (const [action, state, reason] of [
    ["claim", "in_progress", null],
    ["escalate", "escalated", "practice_lead"],
    ["resolve", "resolved", "referred_to_clinic"],
  ]) {
    await open(support, origin, "/platform/support");
    const form = support
      .locator("form")
      .filter({
        has: support.locator('input[name="id"][value="' + issue.id + '"]'),
      })
      .filter({
        has: support.locator('input[name="action"][value="' + action + '"]'),
      });
    const button = form.getByRole("button", { includeHidden: true }).last();
    await reveal(button);
    if (reason)
      await form.locator('select[name="reason"]').selectOption(reason);
    for (const check of await form
      .locator('input[type="checkbox"][required]')
      .all())
      await check.check();
    await button.click();
    await rowAfter(
      "SELECT state FROM platform_support_cases WHERE id=$1",
      [issue.id],
      (record) => record?.state === state,
      "Triage transitioned to " + state,
    );
  }
  await open(patient, origin, "/account/support");
  assert.match(await patient.locator("main").innerText(), /resolved/i);
  await open(auditor, origin, "/platform/audit?q=support.&outcome=allowed");
  assert.ok(
    (await auditor.locator("main").innerText())
      .toLowerCase()
      .includes("support"),
  );
  const downloadLink = auditor
    .getByRole("button", { name: /export|csv/i })
    .first();
  // Move only this disposable operator's verification time beyond the ten-minute window.
  await db().query(
    "UPDATE platform_sessions SET verified_at=now()-interval '11 minutes' WHERE operator_id=$1 AND revoked_at IS NULL",
    [auditAccount.id],
  );
  await downloadLink.click();
  await auditor.waitForURL(
    (url) =>
      url.pathname === "/platform/access/challenge" &&
      url.searchParams.get("step") === "again",
  );
  const before = await db().query(
    "SELECT count(*)::int n FROM platform_audit_events WHERE workspace_id=$1 AND action='audit.exported'",
    [clinic.workspace],
  );
  assert.equal(before.rows[0].n, 0);
  await auditor
    .getByLabel("Authenticator or recovery code")
    .fill(auditAccount.recoveryCodes[0]);
  await auditor
    .getByRole("button", { name: "Verify code", exact: true })
    .click();
  await auditor.waitForURL((url) => url.pathname === "/platform/audit");
  await open(auditor, origin, "/platform/audit?q=support.&outcome=allowed");
  await reveal(downloadLink);
  const downloadWait = auditor.waitForEvent("download");
  await downloadLink.click();
  const download = await downloadWait;
  const stream = await download.createReadStream();
  let csv = "";
  for await (const chunk of stream) csv += chunk.toString();
  assert.match(csv, /support\.resolve|support.{1,5}resolve/i);
  assert.ok(
    !csv.includes(reference) &&
      !csv.includes(clinic.members.find((p) => p.id === "patient").name),
  );
  await rowAfter(
    "SELECT count(*)::int n FROM platform_audit_events WHERE workspace_id=$1 AND action='audit.exported'",
    [clinic.workspace],
    (record) => record?.n === 1,
    "An export was audited exactly once",
  );
  checks.push(
    "A fictional patient reported a complaint about care. A scoped support operator claimed, escalated and resolved it by referral to the clinic. The patient saw the outcome; the operator's queue contained no patient name or appointment reference.",
  );
  checks.push(
    "The auditor's session needed a fresh identity check before export. One unused recovery code completed that check. The filtered file contained no patient identity or appointment reference, and its export added one event.",
  );
}

async function revokeReviewAccess({
  origin,
  app,
  clinic,
  reviewer,
  reviewerAccount,
  checks,
  casePath,
}) {
  const securityAccount = await operator(clinic.workspace, ["security"]);
  const security = await app.page();
  await successfulRole(security, origin, securityAccount);
  await open(security, origin, "/platform/settings");
  const operatorForm = security
    .locator("form")
    .filter({
      has: security.locator(
        'input[name="id"][value="' + reviewerAccount.id + '"]',
      ),
    })
    .filter({ has: security.locator('select[name="role"]') });
  const update = operatorForm.getByRole("button", {
    name: "Update assignment",
    includeHidden: true,
  });
  await reveal(update);
  await operatorForm.getByLabel(/^Change/).selectOption("revoke");
  await operatorForm.getByLabel(/^Role/).selectOption("verification");
  await operatorForm.getByLabel(/^Reason/).selectOption("access_review");
  await operatorForm.locator('input[name="confirm"]').check();
  await update.click();
  await rowAfter(
    "SELECT count(*)::int n FROM platform_operator_grants WHERE operator_id=$1 AND role='verification' AND workspace_id=$2",
    [reviewerAccount.id, clinic.workspace],
    (r) => r?.n === 0,
    "Security role revocation",
  );
  await open(reviewer, origin, casePath);
  assert.equal(new URL(reviewer.url()).pathname, "/platform/access");
  checks.push(
    "A security operator removed the reviewer's verification role with a reason. The next case read on the formerly active reviewer session required sign-in.",
  );
}

test("independent operator verification changes a fictional listing and preserves its existing appointment", async (t) => {
  assert.equal(process.env.MEDBOOK_TEST_PLATFORM, "isolated");
  assert.equal(process.env.MEDBOOK_EVIDENCE_SCANNER, "fixture");
  assert.equal(process.env.MEDBOOK_PLATFORM_ENABLED, "1");
  assert.equal(new URL(process.env.DATABASE_URL).hostname, "127.0.0.1");
  const app = await serve(t);
  const clinic = await makeClinic("Fictional Hillside Credential Clinic");
  const other = await makeClinic("Fictional Riverside Credential Clinic");
  const reference = await reserveVisit(clinic);
  const [reviewerAccount, remoteAccount, supportAccount, auditAccount] =
    await Promise.all([
      operator(clinic.workspace, ["verification", "operations"]),
      operator(other.workspace, ["verification"]),
      operator(clinic.workspace, ["support"]),
      operator(clinic.workspace, ["audit"]),
    ]);
  const [owner, patient, reviewer, outer, support, auditor, visitor] =
    await Promise.all(Array.from({ length: 7 }, () => app.page()));
  const account = (id) => clinic.members.find((member) => member.id === id);
  const { origin } = app;
  const checks = [];
  const stateScreens = { headings: {}, screens: {} };
  await Promise.all([
    clinicSignIn(
      owner,
      origin,
      account("coordinator"),
      clinic.password,
      "/practice/verification",
    ),
    clinicSignIn(
      patient,
      origin,
      account("patient"),
      clinic.password,
      "/appointments/" + reference,
    ),
    startOperatorSignIn(
      reviewer,
      origin,
      reviewerAccount,
      reviewerAccount.password,
    ),
  ]);
  await Promise.all([
    successfulRole(outer, origin, remoteAccount),
    successfulRole(support, origin, supportAccount),
    successfulRole(auditor, origin, auditAccount),
  ]);
  const passwordOnly = await reviewer.request.get(
    origin + "/platform/verification",
    { maxRedirects: 0 },
  );
  assert.ok([302, 303, 307, 308, 401, 403].includes(passwordOnly.status()));
  await finishOperatorSignIn(reviewer, reviewerAccount);
  await open(patient, origin, "/appointments/" + reference);
  await patient.getByText("Ref. " + reference, { exact: true }).waitFor();
  await verifyPublic(visitor, origin, clinic, null, false);
  checks.push(
    "The practice and its clinician were absent from the public directory. A password-only operator could not enter the review queue.",
  );

  const cases = {};
  for (const kind of ["facility", "provider"]) {
    const ref =
      kind === "facility" ? "FICTIONAL-CLINIC-102" : "FICTIONAL-DOCTOR-103";
    const contents = fixtureEvidenceText(ref);
    if (kind === "provider") {
      const before = await db().query(
        "SELECT count(*)::int n FROM platform_evidence",
      );
      await submitApplication(
        owner,
        origin,
        clinic,
        kind,
        ref,
        "Fictional applicant statement without the registry extract.\n",
      );
      const error = owner
        .getByRole("alert")
        .filter({ hasText: /evidence check rejected/i });
      await error.waitFor();
      const recorded = await db().query(
        "SELECT id FROM platform_verification_cases WHERE workspace_id=$1 AND kind='provider'",
        [clinic.workspace],
      );
      assert.equal(recorded.rowCount, 0);
      assert.equal(
        (await db().query("SELECT count(*)::int n FROM platform_evidence"))
          .rows[0].n,
        before.rows[0].n,
      );
      checks.push(
        "An unsupported fictional text extract was rejected at submission. The rejected file and provider case were both absent from storage.",
      );
    }
    await submitApplication(owner, origin, clinic, kind, ref, contents);
    const submitted = await recordByState(clinic, kind, "submitted");
    const casePath = "/platform/verification/" + submitted.id;
    await open(reviewer, origin, "/platform/verification");
    const link = reviewer
      .locator('a[href="' + casePath + '"]')
      .filter({ visible: true })
      .first();
    await link.click();
    await reviewer.waitForURL((url) => url.pathname === casePath);
    await restricted(outer, origin, casePath, ref);
    await restricted(support, origin, casePath, ref);
    await restricted(owner, origin, casePath, ref);
    await decision(reviewer, origin, casePath, "claim");
    await recordByState(clinic, kind, "under_review");
    await open(reviewer, origin, casePath);
    if (kind === "provider") {
      await decision(reviewer, origin, casePath, "request_information");
      await recordByState(clinic, "provider", "needs_information");
      await submitApplication(
        owner,
        origin,
        clinic,
        "provider",
        ref,
        contents,
        submitted.id,
      );
      await recordByState(clinic, "provider", "submitted");
      await decision(reviewer, origin, casePath, "claim");
      await recordByState(clinic, "provider", "under_review");
      await open(reviewer, origin, casePath);
      checks.push(
        "The reviewer requested more information on the provider registration. The practice amended and resubmitted the same case for independent review.",
      );
      const approve = reviewer.getByRole("button", {
        name: "Approve credential",
        exact: true,
        includeHidden: true,
      });
      await reveal(approve);
      await scan(reviewer, "assigned-review-decision", stateScreens);
    }
    await evidenceRecord(reviewer, origin, casePath, contents, visitor);
    await decision(reviewer, origin, casePath, "approve");
    cases[kind] = await recordByState(clinic, kind, "approved");
    if (kind === "facility")
      await verifyPublic(visitor, origin, clinic, null, false);
  }
  const profile =
    "/clinics/" +
    cases.provider.clinic_slug +
    "/" +
    cases.provider.provider_slug;
  await verifyPublic(visitor, origin, clinic, profile, true);
  await visitor
    .getByRole("heading", { name: "Professional registration", exact: true })
    .waitFor();
  await visitor.getByText("Registry checked", { exact: true }).waitFor();
  assert.ok(
    !(await visitor.locator("main").innerText()).includes(
      "FICTIONAL-DOCTOR-103",
    ),
  );
  await scan(visitor, "published-registration", stateScreens);
  checks.push(
    "The clinic saved an incomplete facility draft, resumed it and submitted two fictional text extracts. The assigned officer claimed, opened and checked both cases; each signed evidence link allowed one authorized read. The clinician appeared publicly only after both approvals.",
  );
  checks.push(
    "Clinic authentication, a support-only operator and a reviewer assigned to another practice could not open the registration evidence.",
  );

  const providerPath = "/platform/verification/" + cases.provider.id;
  await open(reviewer, origin, providerPath);
  assert.equal(cases.provider.affected_count, 1, "Real existing visit count");
  await decision(reviewer, origin, providerPath, "suspend");
  await recordByState(clinic, "provider", "suspended");
  await verifyPublic(visitor, origin, clinic, profile, false);
  await open(patient, origin, profile + "/book");
  assert.ok(
    !(await patient.locator("main").innerText()).includes(
      "Confirm appointment",
    ),
  );
  await open(patient, origin, "/appointments/" + reference);
  await patient.getByText("Ref. " + reference, { exact: true }).waitFor();
  await patient.getByText("Due at clinic", { exact: true }).first().waitFor();
  await patient
    .getByText(/Your appointment is still on the diary/)
    .first()
    .waitFor();
  await patient
    .getByRole("button", { name: "Cancel appointment", exact: true })
    .waitFor();
  await scan(patient, "affected-appointment", stateScreens);
  await open(owner, origin, "/practice/verification");
  await owner
    .getByRole("heading", { name: "Appointments needing follow-up" })
    .waitFor();
  await owner.getByRole("link", { name: reference, exact: true }).waitFor();
  await scan(owner, "clinic-follow-up", stateScreens);
  const visit = (
    await db().query(
      "SELECT status FROM appointments WHERE workspace_id=$1 AND reference=$2",
      [clinic.workspace, reference],
    )
  ).rows[0];
  assert.equal(visit.status, "confirmed");
  const slots = await db().query(
    "SELECT count(*)::int n FROM practice_slot_options WHERE workspace_id=$1 AND offered",
    [clinic.workspace],
  );
  assert.equal(slots.rows[0].n, 0);
  checks.push(
    "Suspending the provider removed the public profile and bookable availability. The owner saw the affected appointment. The patient saw a clinic follow-up notice, the existing confirmed visit, its payment status and its cancellation control.",
  );

  await decision(reviewer, origin, providerPath, "reinstate");
  await recordByState(clinic, "provider", "approved");
  await verifyPublic(visitor, origin, clinic, profile, true);
  checks.push(
    "Reinstatement with a fresh registry check restored the listing.",
  );
  await publicInformation({
    origin,
    app,
    clinic,
    author: reviewer,
    visitor,
    clinicPath: "/clinics/" + cases.provider.clinic_slug,
    checks,
    stateScreens,
  });
  await paymentReconciliation({
    origin,
    app,
    clinic,
    office: other,
    owner,
    checks,
  });
  await supportAndAudit({
    origin,
    patient,
    support,
    auditor,
    auditAccount,
    clinic,
    checks,
    reference,
  });
  // Position only the fictional credential's end date in the past. Keep its publication row intact.
  await db().query(
    "UPDATE platform_verification_cases SET expires_at=now()-interval '1 minute' WHERE id=$1",
    [cases.provider.id],
  );
  await recordByState(clinic, "provider", "expired");
  await verifyPublic(visitor, origin, clinic, profile, false);
  await open(reviewer, origin, "/platform/verification?status=expired");
  await reviewer
    .getByRole("link", { name: "Dr. Fictional Credential", exact: true })
    .waitFor();
  await open(patient, origin, "/appointments/" + reference);
  await patient
    .getByText(/Your appointment is still on the diary/)
    .first()
    .waitFor();
  checks.push(
    "Moving this disposable credential past its expiry removed its public profile without waiting for a worker. It appeared in the expired queue and the patient saw the existing visit follow-up notice.",
  );
  await revokeReviewAccess({
    origin,
    app,
    clinic,
    reviewer,
    reviewerAccount,
    checks,
    casePath: providerPath,
  });
  const outcomes = (
    await db().query(
      "SELECT action,count(*)::int count FROM platform_audit_events WHERE workspace_id=$1 AND outcome='allowed' GROUP BY action ORDER BY action",
      [clinic.workspace],
    )
  ).rows;
  const decisions = (
    await db().query(
      "SELECT v.kind,h.action,h.reason FROM platform_verification_history h JOIN platform_verification_cases v ON v.id=h.case_id WHERE h.workspace_id=$1 ORDER BY h.created_at,h.id",
      [clinic.workspace],
    )
  ).rows;
  assert.ok(decisions.length >= 8);
  await writeResult("workflow-screens", stateScreens);
  await writeResult("journey", {
    observedAt: new Date().toISOString(),
    environment:
      "Disposable loopback PostgreSQL and Chromium; fictional clinic, people and documents",
    timeBoundaries:
      "Only the disposable auditor session and provider expiry were positioned around the real clock.",
    affectedExistingVisits: 1,
    usablePublicSlotsDuringSuspension: slots.rows[0].n,
    decisions,
    authorizedEvents: outcomes,
    checks,
  });
  for (const [name, measured] of Object.entries(stateScreens.screens)) {
    assert.equal(measured.overflow, 0, name + " overflow");
    assert.deepEqual(
      measured.violations,
      [],
      name + " automated accessibility",
    );
    assert.deepEqual(measured.small, [], name + " target sizes");
    assert.deepEqual(measured.readability, [], name + " text layout");
  }
});
