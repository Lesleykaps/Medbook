// npm run test:patient-registration uses an optimized build and a disposable local database.
const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs/promises");
const path = require("node:path");
const { setTimeout: delay } = require("node:timers/promises");
const { once } = require("node:events");
const { createServer } = require("node:http");
const { randomUUID } = require("node:crypto");
const next = require("next");
const { db, closePool } = require("../../../lib/booking/database.ts");
const {
  tokenDigest,
  activateAccount,
  endSession,
} = require("../../../lib/booking/identity.ts");
const {
  registrationClinic,
} = require("../../../tests/fixtures/registration-clinic.ts");
process.env.MEDBOOK_QA_OUTPUT ||= path.join(__dirname, "patient-registration");
const {
  chromium,
  newPage,
  open,
  clinicSignIn,
  size,
  writeResult,
} = require("./governance-browser.cjs");
const { scan, mobileSample } = require("./governance.cjs");

async function mailbox(email) {
  const file = path.join(
    process.env.MEDBOOK_ACCOUNT_PREVIEW_DIR,
    "patient-signup-" + tokenDigest(email).slice(0, 20) + ".json",
  );
  for (let i = 0; i < 50; i++) {
    try {
      return JSON.parse(await fs.readFile(file, "utf8"));
    } catch (e) {
      if (e.code !== "ENOENT") throw e;
    }
    await delay(100);
  }
  throw new Error(
    "Fictional verification message did not reach the local preview.",
  );
}

test(
  "new patients verify from a phone, return to their chosen offering and keep clinic records separate",
  { timeout: 300000 },
  async (t) => {
    let server, app, browser;
    t.after(async () => {
      await browser?.close();
      if (server?.listening) await new Promise((resolve) => server.close(resolve));
      await app?.close();
      await closePool();
    });
    assert.equal(process.env.MEDBOOK_TEST_PATIENT_REGISTRATION, "isolated");
    assert.equal(process.env.MEDBOOK_ACCOUNT_MAIL, "preview");
    assert.equal(new URL(process.env.DATABASE_URL).hostname, "127.0.0.1");
    const [north, south] = await Promise.all([
      registrationClinic("Acacia Review Clinic", "Dr. Nyasha Dube"),
      registrationClinic("Jacaranda Review Rooms", "Dr. Rufaro Moyo"),
    ]);
    const password = "Fictional session " + randomUUID();
    for (const clinic of [north, south]) {
      for (const invite of clinic.invites.filter((i) => i.role !== "patient")) {
        const session = await activateAccount(invite.code, password);
        await endSession(session.token);
      }
    }
    server = createServer();
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const port = server.address().port;
    app = next({ dev: false, hostname: "127.0.0.1", port });
    await app.prepare();
    server.on("request", app.getRequestHandler());
    const base = "http://localhost:" + port;
    browser = await chromium.launch({ channel: "chrome" });
    const audit = {
      observedAt: new Date().toISOString(),
      headings: {},
      screens: {},
      outcomes: [],
    };
    async function inspect(page, name) {
      await scan(page, name, audit);
      await size(page, 390);
    }
    async function signup(clinic, name, capture) {
      const guest = await newPage(browser, base);
      await open(guest, base, clinic.path);
      await guest
        .getByRole("heading", { name: "Continue your booking" })
        .waitFor();
      assert.ok(
        (await guest.locator("main").innerText()).includes(clinic.doctor),
      );
      if (capture) await inspect(guest, "booking-entry");
      await guest
        .getByRole("link", { name: "Create a patient account" })
        .click();
      await guest
        .getByRole("heading", { name: "Create a patient account", exact: true })
        .waitFor();
      if (capture) await inspect(guest, "register");
      const email = randomUUID() + "@example.test";
      await guest.getByLabel("Email address").fill(email);
      await guest
        .getByRole("button", { name: "Send verification link" })
        .click();
      await guest.getByText("Check the local email preview").waitFor();
      if (capture) {
        await guest.getByLabel("Email address").fill("");
        await inspect(guest, "email-sent");
      }
      assert.equal(
        (await db().query("SELECT FROM pilot_logins WHERE email=$1", [email]))
          .rowCount,
        0,
      );
      const message = await mailbox(email);
      const url = new URL(message.link);
      assert.equal(message.to, email);
      assert.equal(url.origin, base);
      assert.equal(url.search, "");
      // A fresh browser has neither the original cookies nor a stored booking choice.
      const patient = await newPage(browser, base);
      if (capture) {
        await open(patient, base, url.pathname);
        await inspect(patient, "manual-code");
      }
      await open(patient, base, url.pathname + url.hash);
      await patient.waitForFunction(
        () =>
          document.querySelector('input[name="code"]')?.value.length === 64 &&
          !location.hash,
      );
      if (capture) await inspect(patient, "verify");
      await patient.getByLabel("Full name").fill(name);
      await patient.getByLabel("Create a password").fill(password);
      await patient
        .getByRole("button", { name: "Verify and return to booking" })
        .click();
      await patient.waitForURL(
        (u) => u.pathname === "/doctors/selected-doctor/book",
      );
      assert.ok(
        (await patient.locator("main").innerText()).includes(clinic.doctor),
      );
      assert.equal(
        (
          await db().query("SELECT FROM appointments WHERE workspace_id=$1", [
            clinic.workspace,
          ])
        ).rowCount,
        0,
      );
      await guest.context().close();
      return patient;
    }
    async function confirm(page, clinic) {
      assert.ok(
        (await page.locator("main").innerText()).includes(clinic.clinic),
      );
      await page
        .locator("input[name=time]:enabled")
        .first()
        .locator("..")
        .click();
      await page
        .getByRole("button", { name: "Review appointment", exact: true })
        .click();
      await page
        .getByRole("button", { name: "Confirm appointment", exact: true })
        .click();
      await page.waitForURL(
        (u) => u.pathname === "/appointments" && u.searchParams.has("ref"),
      );
      const ref = new URL(page.url()).searchParams.get("ref");
      assert.match(ref, /^MB-[A-F0-9]+$/);
      await open(page, base, "/appointments/" + ref);
      assert.ok(
        (await page.locator("main").innerText()).includes(clinic.doctor),
      );
      return ref;
    }
    const first = await signup(north, "Tendai Review", true);
    const state = await first.context().storageState();
    const samples = [];
    for (let run = 1; run <= 3; run++) {
      samples.push({
        run,
        ...(await mobileSample(
          browser,
          state,
          "New patient checkout",
          "/doctors/selected-doctor/book",
          base,
        )),
      });
    }
    await writeResult("mobile", {
      method:
        "Three cold Chromium navigations at 390 × 844, 4× CPU slowdown, 150 ms latency and 1.6 Mbps down.",
      checkoutLcpBudgetMs: 2500,
      runs: samples,
    });
    const refNorth = await confirm(first, north);
    const second = await signup(south, "Rudo Review", false);
    const refSouth = await confirm(second, south);
    await open(first, base, "/doctors");
    await first
      .getByRole("link", { name: "Search all MedBook clinics" })
      .click();
    await first
      .getByRole("link", { name: "View profile for " + south.doctor })
      .click();
    await first
      .getByRole("link", { name: "Book appointment", exact: true })
      .first()
      .click();
    await first
      .getByRole("heading", { name: "Book at " + south.clinic })
      .waitFor();
    await inspect(first, "second-clinic");
    await first
      .getByRole("button", { name: "Continue to booking", exact: true })
      .click();
    await first.waitForURL(
      (u) => u.pathname === "/doctors/selected-doctor/book",
    );
    const refShared = await confirm(first, south);
    assert.equal(new Set([refNorth, refSouth, refShared]).size, 3);
    async function calendar(page, own, denied) {
      assert.equal(
        (
          await page.request.get(base + "/appointments/" + own + "/calendar")
        ).status(),
        200,
      );
      for (const ref of denied)
        assert.equal(
          (
            await page.request.get(base + "/appointments/" + ref + "/calendar")
          ).status(),
          404,
        );
    }
    await calendar(first, refShared, [refNorth, refSouth]);
    await calendar(second, refSouth, [refNorth, refShared]);
    await open(first, base, "/appointments");
    await first
      .getByLabel("Appointments at")
      .selectOption({ label: north.clinic });
    await first
      .getByRole("button", { name: "View clinic appointments" })
      .click();
    await first.getByText("Ref. " + refNorth, { exact: true }).waitFor();
    await inspect(first, "my-appointments");
    await calendar(first, refNorth, [refSouth, refShared]);

    for (const [clinic, own, other] of [
      [north, refNorth, refSouth],
      [south, refSouth, refNorth],
    ]) {
      for (const [role, route] of [
        ["admin", "/admin/appointments"],
        ["doctor", "/doctor/schedule"],
        ["receptionist", "/reception"],
      ]) {
        const staff = await newPage(browser, base);
        await clinicSignIn(
          staff,
          base,
          clinic.members.find((m) => m.role === role),
          password,
          route,
        );
        const target = (ref) =>
          role === "receptionist"
            ? "/reception/visits/" + ref
            : route + "?ref=" + ref;
        await open(staff, base, target(own));
        await staff.getByText(own, { exact: true }).first().waitFor();
        if (clinic === south) {
          await open(staff, base, target(refShared));
          await staff.getByText(refShared, { exact: true }).first().waitFor();
        }
        await open(staff, base, target(other));
        const body = await staff.locator("main").innerText();
        assert.equal(body.includes(other), false);
        if (clinic === north) assert.equal(body.includes("Rudo Review"), false);
        if (role === "receptionist")
          assert.match(body, /not found|couldn.t find|unavailable|404/i);
        const { rows: [slot] } = await db().query(
          "SELECT (starts_at AT TIME ZONE 'Africa/Harare')::date::text AS day FROM appointment_detail WHERE workspace_id=$1 AND reference=$2",
          [clinic.workspace, own],
        );
        for (const format of ["csv", "print"]) {
          const exported = await staff.request.post(base + "/practice/calendar/export", {
            headers: { origin: base },
            form: { branch: "pilot-clinic", doctor: "", date: slot.day, format },
          });
          assert.equal(exported.status(), 200);
          const diary = await exported.text();
          assert.ok(diary.includes(own));
          assert.equal(diary.includes(other), false);
          if (clinic === north) assert.equal(diary.includes(refShared), false);
        }
        await staff.context().close();
      }
    }
    for (const [name, check] of Object.entries(audit.screens)) {
      assert.equal(check.overflow, 0, name);
      assert.deepEqual(check.violations, [], name);
      assert.deepEqual(check.small, [], name);
      assert.deepEqual(check.readability, [], name);
    }
    audit.outcomes = [
      "Two independent clinics share the same practitioner slug and internal IDs.",
      "Two new patients verified private local email links in separate browser sessions and booked their chosen doctor.",
      "One patient also booked at the other clinic using the original login and switched back in My appointments.",
      "Each clinic's doctor, receptionist and administrator could read only that clinic's records.",
      "Both clinics exported their own daily diary as CSV and print, with foreign visits excluded for each staff role.",
      "Calendar downloads were allowed for the patient's current clinic record and denied for other clinics and other patients.",
    ];
    await writeResult("journey", audit);
    for (const sample of samples)
      assert.ok(
        sample.lcp < 2500,
        "New patient checkout LCP in run " +
          sample.run +
          " was " +
          sample.lcp +
          " ms",
      );
  },
);
