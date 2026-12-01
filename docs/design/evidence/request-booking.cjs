/* Run npm run test:requests against an optimized local build. */
const assert = require("node:assert/strict");
const test = require("node:test");
const { once } = require("node:events");
const { createServer } = require("node:http");
const { randomUUID } = require("node:crypto");
const path = require("node:path");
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
process.env.MEDBOOK_QA_OUTPUT ||= path.join(__dirname, "request-booking");
const {
  chromium,
  firefox,
  webkit,
  devices,
  newPage,
  open,
  clinicSignIn,
  size,
  writeResult,
} = require("./governance-browser.cjs");
const { scan, mobileSample } = require("./governance.cjs");
const checkoutLcpBudgetMs = 2500;

test(
  "one patient request reaches both dashboards and the branch receptionist, and the doctor decides it",
  { timeout: 420000 },
  async (t) => {
    assert.equal(process.env.MEDBOOK_TEST_REQUEST_BOOKING, "isolated");
    assert.equal(new URL(process.env.DATABASE_URL).hostname, "127.0.0.1");
    assert.equal(process.env.MEDBOOK_EMAIL_MODE, "preview");
    const ws = randomUUID(),
      password = "Fictional request review " + randomUUID();
    const config = structuredClone(
      require("../../../scripts/pilot-clinic.example.json"),
    );
    Object.assign(config, {
      workspace: ws,
      clinic: "Milton Park Medical Rooms",
      ownerAccountId: "coordinator",
    });
    Object.assign(config.doctor, {
      slug: "dr-nyasha-gondo",
      visit: "General consultation",
      weekdays: [1, 2, 3, 4, 5, 6, 7],
      times: ["09:00", "09:30", "10:00", "10:30", "11:00"],
    });
    const names = {
      patient: "Tawanda Moyo",
      clinician: "Dr. Nyasha Gondo",
      coordinator: "Tariro Manyika",
      clerk: "Rudo Nyoni",
    };
    config.members.push({ id: "clerk", role: "receptionist" });
    const members = Object.fromEntries(
      config.members.map((m) => {
        m.email = m.id + "." + ws + "@example.test";
        m.name = names[m.id];
        return [m.id, m];
      }),
    );
    const invitations = await transaction((c) => provisionClinic(c, config));
    for (const { code } of invitations) {
      const session = await activateAccount(code, password);
      assert.ok(session);
      await endSession(session.token);
    }
    await db().query(
      "UPDATE pilot_logins SET email_verified_at=now() WHERE workspace_id=$1 AND account_id='patient'",
      [ws],
    );
    await db().query(
      `INSERT INTO clinic_publications(workspace_id,clinic_id,slug,approved_name,approved_city,approval_reference,approved_at,expires_at,review_fixture)
    SELECT workspace_id,id,'milton-review',name,city,'Fictional review',now(),now()+interval '7 days',true FROM clinics WHERE workspace_id=$1`,
      [ws],
    );
    await db().query(
      `INSERT INTO provider_publications(workspace_id,clinic_id,doctor_id,slug,approved_fields,approval_reference,approved_at,expires_at)
    SELECT workspace_id,clinic_id,doctor_id,private_slug,fields,'Fictional review',now(),now()+interval '7 days' FROM directory_publication_facts WHERE workspace_id=$1`,
      [ws],
    );

    const server = createServer();
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const port = server.address().port;
    const app = next({ dev: false, hostname: "127.0.0.1", port });
    await app.prepare();
    server.on("request", app.getRequestHandler());
    const base = "http://127.0.0.1:" + port,
      browser = await chromium.launch({ channel: "chrome" });
    t.after(async () => {
      await browser.close();
      await new Promise((resolve) => server.close(resolve));
      await app.close();
      await closePool();
    });
    const [patient, owner, doctor, clerk, guest] = await Promise.all(
      Array.from({ length: 5 }, () => newPage(browser, base)),
    );
    const audit = {
      observedAt: new Date().toISOString(),
      headings: {},
      screens: {},
      browsers: { Chromium: browser.version() },
      outcomes: [],
    };
    const inspect = async (page, name) => {
      await scan(page, name, audit);
      await size(page, 390);
    };
    const bookRoute = "/doctors/dr-nyasha-gondo/book";
    await clinicSignIn(
      owner,
      base,
      members.coordinator,
      password,
      "/practice/settings",
    );
    await open(owner, base, "/practice/settings");
    const branch = owner
      .locator("details")
      .filter({
        has: owner.getByRole("button", {
          name: "Save branch settings",
          includeHidden: true,
        }),
      })
      .first();
    await branch.locator("summary").click();
    await branch.locator("[name=requestHours]").fill("6");
    await branch.locator("[name=reason]").selectOption("scheduling");
    await branch.getByRole("button", { name: "Save branch settings" }).click();
    await branch.getByText("Branch settings saved.").waitFor();
    await inspect(owner, "branch-policy");
    await branch.locator("summary").click();
    const service = owner
      .locator("details")
      .filter({
        has: owner.getByRole("button", {
          name: "Save service",
          exact: true,
          includeHidden: true,
        }),
      })
      .first();
    await service.locator("summary").click();
    await service.locator("[name=bookingMode]").selectOption("request");
    await service.locator("[name=reason]").selectOption("scheduling");
    await service.getByRole("button", { name: "Save service" }).click();
    await service.getByText("Service saved.").waitFor();
    await inspect(owner, "service-settings");
    await open(guest, base, "/find-care");
    await guest.getByText("Request to book", { exact: true }).first().waitFor();
    await inspect(guest, "doctor-search");
    await guest
      .getByRole("link", { name: /View profile/ })
      .first()
      .click();
    await guest.getByRole("heading", { name: "Request a visit" }).waitFor();
    await inspect(guest, "public-profile");
    const publicCheckout = await guest
      .getByRole("link", { name: "Request appointment", exact: true })
      .first()
      .getAttribute("href");
    const gate = await guest.request.get(new URL(publicCheckout, base).href, {
      maxRedirects: 0,
    });
    assert.ok([303, 307, 308].includes(gate.status()));
    assert.match(gate.headers().location, /access/);
    await Promise.all([
      clinicSignIn(patient, base, members.patient, password, bookRoute),
      clinicSignIn(
        doctor,
        base,
        members.clinician,
        password,
        "/doctor/schedule",
      ),
      clinicSignIn(clerk, base, members.clerk, password, "/reception"),
    ]);
    async function request(capture) {
      await open(patient, base, bookRoute);
      await patient
        .getByRole("heading", { name: "Request an appointment", exact: true })
        .waitFor();
      assert.equal(
        await patient.locator("input[name=payment-method]").count(),
        1,
      );
      if (capture) {
        const selectedDate = patient.locator('input[name="date"]:checked');
        const firstDate = await selectedDate.inputValue();
        await patient.getByRole("button", { name: "Later dates" }).click();
        assert.notEqual(await selectedDate.inputValue(), firstDate);
        await patient.getByRole("button", { name: "Earlier dates" }).click();
        assert.equal(await selectedDate.inputValue(), firstDate);
      }
      await patient
        .locator("input[name=time]:enabled")
        .first()
        .locator("..")
        .click();
      if (capture) await inspect(patient, "checkout");
      await patient
        .getByRole("button", { name: "Review request", exact: true })
        .click();
      if (capture) await inspect(patient, "checkout-review");
      await patient
        .getByRole("button", { name: "Request appointment", exact: true })
        .click();
      await patient.waitForURL(
        (u) => u.pathname === "/appointments" && u.searchParams.has("ref"),
      );
      const ref = new URL(patient.url()).searchParams.get("ref");
      assert.match(ref, /^MB-[A-F0-9]+$/);
      return ref;
    }
    const reference = await request(true);
    await open(patient, base, "/appointments/" + reference);
    await patient.getByRole("button", { name: "Withdraw request" }).waitFor();
    assert.equal(
      (
        await patient.request.get(
          base + "/appointments/" + reference + "/calendar",
        )
      ).status(),
      404,
    );
    await inspect(patient, "patient-pending");
    await open(doctor, base, "/doctor/schedule");
    await doctor
      .getByRole("region", { name: /Requests to review/ })
      .getByRole("link", { name: new RegExp(reference) })
      .click();
    await doctor.waitForURL((url) => url.searchParams.get("ref") === reference);
    await doctor.getByRole("button", { name: "Approve request" }).waitFor();
    await doctor.waitForFunction(
      () => document.title === "My schedule | MedBook Pro",
      null,
      { timeout: 3000 },
    );
    await inspect(doctor, "doctor-schedule");
    await open(owner, base, "/admin/appointments?ref=" + reference);
    await owner.getByLabel("Filter by status").selectOption("pending_review");
    await owner.getByText(reference, { exact: true }).first().waitFor();
    assert.equal(
      await owner.getByRole("button", { name: "Approve request" }).count(),
      0,
    );
    await inspect(owner, "admin-register");
    await open(clerk, base, "/reception/visits/" + reference);
    await clerk.getByText(/assigned practitioner can review/).waitFor();
    assert.equal(
      await clerk
        .getByRole("button", { name: /Approve request|Check in patient/ })
        .count(),
      0,
    );
    await inspect(clerk, "reception-detail");
    const diary = await clerk
      .getByRole("link", { name: "Daily queue", exact: true })
      .last()
      .getAttribute("href");
    await open(clerk, base, diary);
    await clerk
      .locator("#awaiting-review")
      .getByText("Tawanda Moyo", { exact: true })
      .waitFor();
    await inspect(clerk, "reception-queue");
    const cold = [];
    for (const [account, label, route] of [
      [patient, "Patient checkout", bookRoute],
      [doctor, "Practitioner review", "/doctor/schedule?ref=" + reference],
    ]) {
      const state = await account.context().storageState();
      for (let run = 1; run <= 3; run++)
        cold.push({
          run,
          ...(await mobileSample(browser, state, label, route, base)),
        });
    }
    await writeResult("mobile", {
      method:
        "Three cold 390 × 844 navigations per screen in Chromium, 4× CPU slowdown, 150 ms latency and 1.6 Mbps down.",
      checkoutLcpBudgetMs,
      runs: cold,
    });
    await doctor.getByRole("button", { name: "Approve request" }).click();
    await doctor
      .locator("#appointment-details")
      .getByText("Confirmed", { exact: true })
      .waitFor();
    for (const [p, route] of [
      [patient, "/appointments/"],
      [clerk, "/reception/visits/"],
      [owner, "/admin/appointments?ref="],
    ]) {
      await open(p, base, route + reference);
      await p.getByText("Confirmed", { exact: true }).first().waitFor();
      await p
        .getByText(/Due at clinic/i)
        .first()
        .waitFor();
    }
    assert.equal(
      (
        await patient.request.get(
          base + "/appointments/" + reference + "/calendar",
        )
      ).status(),
      200,
    );
    await inspect(patient, "patient-approved");
    const declined = await request(false);
    await open(doctor, base, "/doctor/schedule?ref=" + declined);
    await doctor.getByRole("button", { name: "Decline request" }).click();
    await doctor
      .getByLabel("Reason shared with the patient")
      .selectOption("schedule_conflict");
    await inspect(doctor, "practitioner-decline");
    await doctor.getByRole("button", { name: "Confirm decline" }).click();
    await doctor
      .locator("#appointment-details")
      .getByText("Request declined", { exact: true })
      .waitFor();
    await open(patient, base, "/appointments/" + declined);
    await patient
      .getByText("The practitioner is unavailable at this time.", {
        exact: true,
      })
      .waitFor();
    const withdrawn = await request(false);
    await open(patient, base, "/appointments/" + withdrawn);
    await patient.getByRole("button", { name: "Withdraw request" }).click();
    await patient.getByRole("button", { name: "Confirm withdrawal" }).click();
    await patient
      .getByText("The request was withdrawn and the time was released.")
      .waitFor();
    for (const [name, engine, options] of [
      ["Firefox", firefox, {}],
      ["iPhone WebKit emulation", webkit, devices["iPhone 13"]],
    ]) {
      const other = await engine.launch();
      try {
        const page = await newPage(other, base, {
          ...options,
          storageState: await patient.context().storageState(),
        });
        await open(page, base, bookRoute);
        await page
          .locator("input[name=time]:enabled")
          .first()
          .locator("..")
          .click();
        await page
          .getByRole("button", { name: "Review request", exact: true })
          .click();
        await page
          .getByRole("button", { name: "Request appointment", exact: true })
          .waitFor();
        await open(page, base, "/appointments/" + reference);
        await page.getByText("Confirmed", { exact: true }).first().waitFor();
        audit.browsers[name] = other.version();
      } finally {
        await other.close();
      }
    }
    const demoOrigin = `http://localhost:${port}`;
    const demo = await newPage(browser, demoOrigin);
    const demoResponse = await open(demo, demoOrigin, "/preview/start?next=/patient");
    assert.equal(demoResponse.status(), 200);
    assert.equal(new URL(demo.url()).pathname, "/patient");
    await demo.getByRole("button", { name: "Demo workspace" }).press("Enter");
    await demo.getByRole("menuitem", { name: "Doctor schedule" }).press("Enter");
    await demo.waitForURL((url) => url.pathname === "/doctor/schedule");
    audit.outcomes.push(
      "Clinic saved six-hour deadline and request mode",
      "Public search and profile reflected the policy",
      "Signed-out checkout required sign-in",
      "Same reference pending then confirmed in four role sessions",
      "Calendar download available after approval",
      "Structured decline reached the patient",
      "Patient withdrawal released the request",
      "Demo patient switched to the doctor schedule using the keyboard",
    );
    await writeResult("journey", audit);
    for (const sample of cold.filter(({ screen }) => screen === "Patient checkout")) {
      assert.ok(
        sample.lcp < checkoutLcpBudgetMs,
        `Cold checkout run ${sample.run} painted in ${sample.lcp} ms (budget < ${checkoutLcpBudgetMs} ms)`,
      );
    }
    assert.deepEqual(
      Object.entries(audit.screens).filter(
        ([, s]) =>
          s.overflow ||
          s.violations.length ||
          s.readability.length ||
          s.small.length,
      ),
      [],
    );
  },
);
