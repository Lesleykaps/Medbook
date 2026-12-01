/* Run with npm run test:onboarding after an optimized local build. */
const assert = require("node:assert/strict");
const test = require("node:test");
const path = require("node:path");
const fs = require("node:fs/promises");
const { randomUUID } = require("node:crypto");
const { once } = require("node:events");
const { createServer } = require("node:http");
const next = require("next");
const { db, closePool } = require("../../../lib/booking/database.ts");
const { tokenDigest } = require("../../../lib/booking/identity.ts");
const {
  provisionOperator,
  generateTotpSecret,
  newRecoveryCodes,
  startOperatorLogin,
  completeOperatorLogin,
  currentTotp,
  operatorForToken,
} = require("../../../lib/platform/identity.ts");
const { reviewVerification } = require("../../../lib/platform/verification.ts");
const { fixtureEvidenceText } = require("../../../lib/platform/evidence.ts");
process.env.MEDBOOK_QA_OUTPUT ||= path.join(__dirname, "provider-onboarding");
const {
  newPage,
  open,
  clinicSignIn,
  chromium,
  firefox,
  webkit,
  devices,
  writeResult,
} = require("./governance-browser.cjs");
const { scan } = require("./governance.cjs");

async function ownerSubmission(page, base, kind, doctorId) {
  await open(page, base, "/practice/verification");
  await page
    .getByLabel(/^Credential subject/)
    .selectOption(
      JSON.stringify([kind, "main", kind === "provider" ? doctorId : null]),
    );
  await page
    .getByLabel("Regulator", { exact: true })
    .fill("Fictional verification board");
  await page
    .getByLabel("Registration number", { exact: true })
    .fill("TEST-" + kind.toUpperCase());
  await page
    .getByLabel("Scope of practice or facility services")
    .fill("Fictional general practice consultation");
  await page.getByLabel("Evidence file").setInputFiles({
    name: "registry.txt",
    mimeType: "text/plain",
    buffer: Buffer.from(fixtureEvidenceText("FICTIONAL-ONBOARDING")),
  });
  await page.getByRole("button", { name: "Submit for review" }).click();
  const label =
    kind === "facility" ? "Fictional Jacaranda Rooms" : "Dr. Fictional Ndlovu";
  const saved = page
    .getByRole("complementary")
    .locator(".gov-row")
    .filter({ has: page.getByRole("link", { name: label, exact: true }) });
  await saved.getByText("Submitted", { exact: true }).waitFor();
}
async function approve(officer, record) {
  const claimed = await reviewVerification(officer, record.id, {
    version: record.version,
    decision: "claim",
    reason: "assigned_review",
  });
  const day = (n) =>
    new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
  return reviewVerification(officer, record.id, {
    version: claimed.version,
    decision: "approve",
    reason: "registry_confirmed",
    registryRef: "FICTIONAL-REGISTRY",
    checkedOn: day(0),
    expiresOn: day(90),
  });
}
test(
  "public acquisition through private setup, independent credentials and first bookable listing",
  { timeout: 420000 },
  async (t) => {
    assert.equal(process.env.MEDBOOK_TEST_ONBOARDING, "isolated");
    assert.equal(new URL(process.env.DATABASE_URL).hostname, "127.0.0.1");
    assert.equal(process.env.MEDBOOK_ACCOUNT_MAIL, "preview");
    const baseWs = randomUUID(),
      verifier = process.env.MEDBOOK_PROVIDER_REVIEWER_EMAIL;
    const secret = generateTotpSecret(),
      verifierPassword = "Fictional verifier " + randomUUID();
    await db().query("INSERT INTO workspaces(id,demo) VALUES($1,false)", [
      baseWs,
    ]);
    await provisionOperator({
      email: verifier,
      name: "Fictional independent verifier",
      password: verifierPassword,
      totpSecret: secret,
      recoveryCodes: newRecoveryCodes(),
      grants: [{ workspace: baseWs, role: "verification" }],
    });
    const server = createServer();
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const port = server.address().port,
      base = "http://127.0.0.1:" + port;
    const app = next({ dev: false, hostname: "127.0.0.1", port });
    let browser;
    t.after(async () => {
      await browser?.close();
      server.closeAllConnections();
      await new Promise((r) => server.close(r));
      await app.close();
      await closePool();
    });
    await app.prepare();
    server.on("request", app.getRequestHandler());
    browser = await chromium.launch({ channel: "chrome" });
    const page = await newPage(browser, base),
      guest = await newPage(browser, base);
    const audit = {
      observedAt: new Date().toISOString(),
      environment:
        "Disposable loopback database, fictional roles and private email preview",
      headings: {},
      screens: {},
      checks: [],
      performance: {},
      browsers: {},
    };
    const screenshot = async (p, name) => {
      await scan(p, name, audit);
      await p.setViewportSize({ width: 390, height: 844 });
    };
    await open(page, base, "/");
    await page.getByRole("button", { name: "Open navigation" }).click();
    await page
      .getByRole("dialog", { name: "Navigation" })
      .getByRole("link", { name: "For providers" })
      .click();
    await page
      .getByRole("heading", { name: /Less administration/ })
      .waitFor();
    await screenshot(page, "for-providers");
    const perfPage = await newPage(browser, base);
    for (const route of ["/for-providers", "/pricing"]) {
      await open(perfPage, base, route);
      audit.performance[route] = await perfPage.evaluate(() => {
        const n = performance.getEntriesByType("navigation")[0],
          r = performance
            .getEntriesByType("resource")
            .filter((v) => v.initiatorType !== "fetch");
        return {
          coldOrWarm: "local browser navigation",
          domContentLoadedMs: Math.round(n.domContentLoadedEventEnd),
          loadMs: Math.round(n.loadEventEnd),
          transferredBytes:
            n.transferSize + r.reduce((a, v) => a + v.transferSize, 0),
        };
      });
    }
    await perfPage.context().close();
    await page.getByRole("link", { name: "Full pricing details" }).click();
    await page.getByText("Proposed pilot prices", { exact: false }).waitFor();
    await screenshot(page, "pricing");
    await page.getByRole("link", { name: "Set up your practice" }).click();
    await screenshot(page, "signup");
    const email = randomUUID() + "@example.test",
      password = "Fictional owner " + randomUUID();
    await page.getByLabel("Work email address").fill(email);
    await page.getByRole("button", { name: "Send verification link" }).click();
    await page
      .getByText("Verification link prepared", { exact: true })
      .waitFor();
    const message = JSON.parse(
      await fs.readFile(
        path.join(
          process.env.MEDBOOK_ACCOUNT_PREVIEW_DIR,
          "provider-signup-" + tokenDigest(email).slice(0, 20) + ".json",
        ),
        "utf8",
      ),
    );
    const verify = new URL(message.link);
    assert.equal(verify.origin, base);
    assert.equal(
      (await db().query("SELECT FROM pilot_logins WHERE email=$1", [email]))
        .rowCount,
      0,
    );
    await open(page, base, verify.pathname);
    await screenshot(page, "verify");
    await open(page, base, verify.pathname + verify.hash);
    await page.waitForFunction(
      () =>
        document.querySelector('input[name="code"]')?.value.length === 64 &&
        !location.hash,
    );
    await page.getByLabel("Your full name").fill("Dr. Fictional Ndlovu");
    await page.getByLabel("Create a password").fill(password);
    await page.getByRole("button", { name: "Create private practice" }).click();
    await page.waitForURL((u) => u.pathname === "/practice/onboarding");
    await screenshot(page, "practice-setup");
    await page.getByLabel("My individual practice").check();
    await page
      .getByLabel("Practice or facility name")
      .fill("Fictional Jacaranda Rooms");
    await page.getByLabel("City or town").fill("Gweru");
    await page.getByRole("button", { name: "Save practice details" }).click();
    await page.getByLabel("Professional display name").waitFor();
    await screenshot(page, "service-setup");
    await page
      .getByLabel("Discipline", { exact: true })
      .fill("General practice");
    await page.getByLabel("Professional qualifications").fill("MBChB");
    await page.getByLabel("Languages (optional)").fill("English, Shona");
    await page
      .getByLabel("Biography (optional)")
      .fill("Fictional practitioner for the local registration rehearsal.");
    await page.getByLabel("Visit or service name").fill("General consultation");
    await page.getByLabel("Consultation fee (USD)").fill("35");
    await page
      .getByRole("button", { name: "Save practitioner and service" })
      .click();
    await page.getByRole("link", { name: "Preview and edit profile" }).click();
    await page.getByText(/USD 35.00/).waitFor();
    await screenshot(page, "profile-preview");
    const {
      rows: [s],
    } = await db().query(
      "SELECT o.workspace_id,o.doctor_id FROM provider_onboarding o JOIN pilot_logins l USING(workspace_id) WHERE l.email=$1",
      [email],
    );
    assert.equal(
      (
        await db().query(
          "SELECT FROM published_directory_offerings WHERE workspace_id=$1",
          [s.workspace_id],
        )
      ).rowCount,
      0,
    );
    const preview = await open(guest, base, "/practice/onboarding/preview");
    assert.equal(preview.status(), 200);
    assert.equal(new URL(guest.url()).pathname, "/access");
    await page
      .getByRole("link", { name: "Manage availability", exact: true })
      .click();
    await page.getByRole("button", { name: "Add hours for Monday" }).click();
    await page.getByRole("button", { name: "Save availability" }).click();
    await page.getByText(/Availability saved/).waitFor();
    const entries = () =>
      db().query(
        "SELECT count(*)::int AS total,count(*) FILTER(WHERE offered)::int AS offered FROM practice_slot_options WHERE workspace_id=$1",
        [s.workspace_id],
      );
    const before = (await entries()).rows[0];
    assert.ok(before.total > 0);
    assert.equal(before.offered, 0);
    await ownerSubmission(page, base, "facility", s.doctor_id);
    await ownerSubmission(page, base, "provider", s.doctor_id);
    await open(page, base, "/practice/onboarding");
    await page.getByText("In review", { exact: true }).waitFor();
    await screenshot(page, "review-checklist");
    await page.setViewportSize({ width: 1440, height: 900 });
    await page
      .getByRole("button", { name: "Sign out", exact: true })
      .filter({ visible: true })
      .first()
      .click();
    await page.waitForURL((u) => u.pathname === "/access");
    await clinicSignIn(page, base, { email }, password, "/patient");
    assert.equal(new URL(page.url()).pathname, "/practice/onboarding");
    await page
      .getByText("Fictional Jacaranda Rooms · Gweru", { exact: true })
      .first()
      .waitFor();
    audit.checks.push(
      "Visitor reached pricing and signup by phone; email verification, private solo setup, profile preview, Monday hours, both private submissions and ordinary return sign-in used the same workspace.",
    );
    const challenge = await startOperatorLogin(verifier, verifierPassword);
    assert.ok(challenge);
    const operator = await operatorForToken(
      await completeOperatorLogin(challenge, currentTotp(secret)),
    );
    assert.ok(operator);
    const cases = (
      await db().query(
        "SELECT id,kind,version FROM platform_verification_cases WHERE workspace_id=$1 ORDER BY kind",
        [s.workspace_id],
      )
    ).rows;
    assert.equal(cases.length, 2);
    await approve(operator, cases[0]);
    assert.equal((await entries()).rows[0].offered, 0);
    await approve(operator, cases[1]);
    assert.ok((await entries()).rows[0].offered > 0);
    const {
      rows: [pub],
    } = await db().query(
      "SELECT clinic_key,slug FROM published_directory_offerings WHERE workspace_id=$1",
      [s.workspace_id],
    );
    await open(guest, base, "/clinics/" + pub.clinic_key + "/" + pub.slug);
    await guest
      .getByRole("heading", { level: 1, name: "Dr. Fictional Ndlovu" })
      .waitFor();
    await open(page, base, "/practice/onboarding");
    await page.getByText("Published", { exact: true }).waitFor();
    audit.checks.push(
      "The Basic plan with real weekly hours produced zero bookable slots before review or after facility approval alone. The independently scoped officer approved the practitioner and the same diary and fee appeared in the fictional directory.",
    );
    await open(page, base, "/practice/onboarding/preview");
    await page.getByText("Edit professional profile", { exact: true }).click();
    await page
      .getByLabel("Biography (optional)")
      .fill("Updated fictional professional biography.");
    await page.getByRole("button", { name: "Save profile changes" }).click();
    await page.getByText("Changes saved.", { exact: true }).waitFor();
    assert.equal((await entries()).rows[0].offered, 0);
    await open(page, base, "/practice/onboarding");
    await page.getByText("Action needed", { exact: true }).waitFor();
    audit.checks.push(
      "Editing the approved biography immediately removed public booking availability and the checklist explained how to request a fresh review.",
    );
    const teamPage = await newPage(browser, base),
      teamEmail = randomUUID() + "@example.test";
    await open(teamPage, base, "/for-providers/signup");
    await teamPage.getByLabel("Work email address").fill(teamEmail);
    await teamPage
      .getByRole("button", { name: "Send verification link" })
      .click();
    await teamPage
      .getByText("Verification link prepared", { exact: true })
      .waitFor();
    const inbox = JSON.parse(
      await fs.readFile(
        path.join(
          process.env.MEDBOOK_ACCOUNT_PREVIEW_DIR,
          "provider-signup-" + tokenDigest(teamEmail).slice(0, 20) + ".json",
        ),
        "utf8",
      ),
    );
    const teamLink = new URL(inbox.link);
    assert.equal(teamLink.origin, base);
    await open(teamPage, base, teamLink.pathname + teamLink.hash);
    await teamPage
      .getByLabel("Your full name")
      .fill("Fictional Clinic Manager");
    await teamPage
      .getByLabel("Create a password")
      .fill("Fictional clinic " + randomUUID());
    await teamPage
      .getByRole("checkbox", { name: /14-day Clinic trial/ })
      .check();
    await teamPage
      .getByRole("button", { name: "Create private practice" })
      .click();
    await teamPage.getByLabel("A clinic team").check();
    await teamPage
      .getByLabel("Practice or facility name")
      .fill("Fictional Hillside Clinic");
    await teamPage.getByLabel("City or town").fill("Bulawayo");
    await teamPage
      .getByRole("button", { name: "Save practice details" })
      .click();
    await teamPage.getByRole("link", { name: "Invite a practitioner" }).click();
    const invite = teamPage.locator("form").filter({
      has: teamPage.getByRole("button", { name: "Create invitation" }),
    });
    await invite.getByLabel("Full name").fill("Dr. Fictional Banda");
    await invite.getByLabel("Staff email").fill(randomUUID() + "@example.test");
    await invite
      .getByRole("combobox", { name: /^Role\b/ })
      .selectOption("doctor");
    await invite.getByLabel("Discipline").fill("Dentistry");
    await invite.getByRole("button", { name: "Create invitation" }).click();
    await teamPage
      .getByText("Dr. Fictional Banda", { exact: true })
      .first()
      .waitFor();
    await open(teamPage, base, "/practice/onboarding");
    await teamPage
      .getByRole("combobox", { name: /^Practitioner\b/ })
      .selectOption({ label: "Dr. Fictional Banda" });
    await teamPage.getByLabel("Discipline", { exact: true }).fill("Dentistry");
    await teamPage.getByLabel("Professional qualifications").fill("BDS");
    await teamPage
      .getByLabel("Visit or service name")
      .fill("Dental assessment");
    await teamPage.getByLabel("Consultation fee (USD)").fill("25");
    await teamPage
      .getByRole("button", { name: "Save practitioner and service" })
      .click();
    await teamPage
      .getByRole("link", { name: "Preview and edit profile" })
      .waitFor();
    await screenshot(teamPage, "team-checklist");
    const teamPlan = await db().query(
      "SELECT v.status,v.code FROM billing_subscription_access v JOIN pilot_logins l USING(workspace_id) WHERE l.email=$1",
      [teamEmail],
    );
    assert.equal(teamPlan.rows[0].code, "clinic");
    assert.equal(teamPlan.rows[0].status, "trial");
    audit.checks.push(
      "A second owner opted into the Clinic trial, invited a named practitioner at a different branch, and linked the correct practitioner, service and fee to the private clinic profile.",
    );
    for (const [name, engine, options] of [
      ["Firefox", firefox, {}],
      ["iPhone WebKit emulation", webkit, devices["iPhone 13"]],
    ]) {
      const other = await engine.launch();
      try {
        const p = await newPage(other, base, options);
        await open(p, base, "/for-providers");
        await p.getByRole("link", { name: "Full pricing details" }).click();
        await p.waitForURL(url => url.pathname === "/pricing");
        await p.getByRole("link", { name: "Set up your practice" }).click();
        await p.getByLabel("Work email address").waitFor();
        audit.browsers[name] = other.version();
      } finally {
        await other.close();
      }
    }
    audit.browsers.Chromium = browser.version();
    await writeResult("journey", audit);
    for (const [name, screen] of Object.entries(audit.screens)) {
      assert.equal(screen.overflow, 0, name + " horizontal overflow");
      assert.deepEqual(screen.violations, [], name + " axe rules");
      assert.deepEqual(screen.small, [], name + " control sizes");
      assert.deepEqual(screen.readability, [], name + " text layout");
    }
  },
);
