// Run via npm run test:candidate using a freshly migrated local PostgreSQL cluster.
const test = require("node:test"),
  assert = require("node:assert/strict");
const { once } = require("node:events"),
  { createServer } = require("node:http"),
  path = require("node:path");
const next = require("next");
const { transaction, closePool } = require("../../../lib/booking/database.ts");
const { newSession } = require("../../../lib/booking/identity.ts");
const {
  registrationClinic,
} = require("../../../tests/fixtures/registration-clinic.ts");
process.env.MEDBOOK_QA_OUTPUT ||= path.join(__dirname, "candidate");
const {
  chromium,
  open,
  newPage,
  writeResult,
  size,
} = require("./governance-browser.cjs");
const { scan } = require("./governance.cjs");
test(
  "mobile patient and manager can follow an opening, record a receipt and handle a privacy request",
  { timeout: 360000 },
  async (t) => {
    assert.equal(process.env.MEDBOOK_TEST_CANDIDATE, "isolated");
    assert.equal(new URL(process.env.DATABASE_URL).hostname, "127.0.0.1");
    const clinic = await registrationClinic(
      "Fictional Candidate Practice",
      "Dr Fictional Ndlovu",
    );
    const login = async (role, id) =>
      transaction(
        async (c) =>
          (
            await newSession(c, {
              workspace_id: clinic.workspace,
              role,
              account_id: id,
            })
          ).token,
      );
    await transaction((c) =>
      c.query(
        "UPDATE pilot_logins SET email_verified_at=now() WHERE workspace_id=$1 AND account_id='patient'",
        [clinic.workspace],
      ),
    );
    const server = createServer();
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const port = server.address().port,
      base = "http://localhost:" + port;
    const app = next({ dev: false, hostname: "127.0.0.1", port });
    let browser;
    t.after(async () => {
      await browser?.close();
      await app.close();
      server.closeAllConnections();
      await new Promise((r) => server.close(r));
      await closePool();
    });
    await app.prepare();
    server.on("request", app.getRequestHandler());
    browser = await chromium.launch({ channel: "chrome" });
    const patient = await newPage(browser, base),
      admin = await newPage(browser, base),
      guest = await newPage(browser, base);
    const audit = {
      scope:
        "Synthetic accounts, isolated local PostgreSQL, optimized Next build",
      headings: {},
      screens: {},
    };
    const check = async (page, name) => {
      await scan(page, name, audit);
      await size(page, 390);
    };
    await open(guest, base, "/help");
    await check(guest, "help");
    for (const info of [
      "contact",
      "complaints",
      "privacy",
      "terms",
      "accessibility",
      "verification",
    ])
      assert.equal((await open(guest, base, "/" + info)).status(), 200);
    await open(guest, base, "/locations/harare");
    await check(guest, "city");
    assert.equal(
      (await open(guest, base, "/locations/unpublished-place")).status(),
      404,
    );
    await patient
      .context()
      .addCookies([
        {
          name: "medbook_session",
          value: await login("patient", "patient"),
          url: base,
        },
      ]);
    await admin
      .context()
      .addCookies([
        {
          name: "medbook_session",
          value: await login("admin", "coordinator"),
          url: base,
        },
      ]);
    await open(patient, base, "/doctors/selected-doctor/book");
    await patient.getByText("Looking for an earlier time?").click();
    await patient.getByRole("button", { name: "Join waitlist" }).click();
    await patient.getByRole("heading", { name: "My waitlist" }).waitFor();
    await check(patient, "waitlist");
    const opening = patient.getByRole("link", { name: "Review this opening" });
    await opening.click();
    await patient.getByRole("heading",{name:"Book an appointment",exact:true}).waitFor();
    await patient.locator('input[name="time"]:checked').waitFor({state:"attached"});
    assert.equal(
      await patient.locator('input[name="time"]:checked').count(),
      1,
    );
    await patient
      .getByRole("button", {
        name: /review appointment|review booking|review visit/i,
      })
      .first()
      .click();
    await patient
      .getByRole("button", {
        name: /confirm appointment|confirm booking|book appointment/i,
      })
      .first()
      .click();
    await patient
      .getByText("Appointment confirmed", { exact: true })
      .first()
      .waitFor();
    const ref = (await patient.locator("main").innerText()).match(
      /MB-[A-F0-9]+/,
    )[0];
    await open(admin, base, "/admin/analytics/" + ref);
    await admin.getByText("Record money received").click();
    await admin.getByLabel("Amount received (booked currency)").fill("5.00");
    await admin.getByRole("button", { name: "Save payment" }).click();
    await admin.getByText("Payment record saved.").waitFor();
    await check(admin, "clinic-receipt");
    await open(patient, base, "/appointments/" + ref);
    await patient.getByText(/Net received.+5.00/).waitFor();
    await open(admin, base, "/admin/analytics");
    await check(admin, "reports");
    await open(patient, base, "/account/privacy");
    await patient.getByLabel("Request type").selectOption("deletion");
    await patient.getByRole("button", { name: "Submit request" }).click();
    await open(admin, base, "/admin/data-requests");
    await admin.getByRole("button", { name: "Start review" }).click();
    await admin.getByText("Place a retention hold").click();
    await admin
      .getByLabel("Review on")
      .fill(new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10));
    await admin.getByRole("button", { name: "Record hold" }).click();
    await admin
      .getByRole("button", { name: "Release retention hold" })
      .waitFor();
    await open(patient, base, "/account/privacy");
    await patient.getByText(/review this hold on/).waitFor();
    await check(patient, "retained-diary");
    await open(patient, base, "/account/channels");
    await check(patient, "permissions");
    await open(admin, base, "/access/security");
    await check(admin, "staff-security");
    await open(admin, base, "/practice/calendar");
    await admin.getByText("Share booking links", { exact: true }).click();
    const sharedUrl = await admin.getByRole("textbox", { name: /^Booking link for/ }).inputValue();
    assert.equal(sharedUrl, base + clinic.path);
    const qrPath = await admin.getByRole("link", { name: /^Download booking QR code/ }).getAttribute("href");
    await check(admin, "share-booking");
    const qr = await guest.request.get(base + qrPath);
    assert.equal(qr.status(), 200);
    assert.match(qr.headers()["content-disposition"], /^attachment;/);
    await guest.addScriptTag({ path: require.resolve("jsqr") });
    const decoded = await guest.evaluate(async (svg) => {
      const image = new Image();
      image.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = image.width;
      canvas.height = image.height;
      const context = canvas.getContext("2d");
      context.drawImage(image, 0, 0);
      const bitmap = context.getImageData(0, 0, image.width, image.height);
      return window.jsQR(bitmap.data, bitmap.width, bitmap.height)?.data;
    }, await qr.text());
    assert.equal(decoded, sharedUrl);
    const booking = await guest.request.get(sharedUrl, { maxRedirects: 0 });
    assert.equal(new URL(booking.headers().location, base).searchParams.get("next"), clinic.path);
    await transaction((c) => c.query("UPDATE provider_publications SET withdrawn_at=now() WHERE workspace_id=$1", [clinic.workspace]));
    assert.equal((await guest.request.get(base + qrPath)).status(), 404);
    assert.equal((await guest.request.get(sharedUrl)).status(), 404);
    await open(admin, base, "/practice/calendar");
    assert.equal(await admin.getByText("Share booking links", { exact: true }).count(), 0);
    // Never capture an enrollment key, recovery code, cookie or real recipient.
    for (const [screen, result] of Object.entries(audit.screens)) {
      assert.equal(result.overflow, 0, screen + " reflow");
      assert.deepEqual(result.violations, [], screen + " accessibility");
      assert.deepEqual(result.small, [], screen + " target size");
      assert.deepEqual(result.readability, [], screen + " readable text");
    }
    await writeResult("verification", {
      ...audit,
      appointmentReferenceShared: true,
      bookingQrDecodedAndWithdrawalVerified: true,
      checkedAt: new Date().toISOString(),
    });
  },
);
