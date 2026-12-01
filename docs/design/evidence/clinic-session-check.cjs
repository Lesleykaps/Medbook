// Technical rehearsal only. Participant journeys and observation scores stay blank.
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const { Client } = require("pg");
const {
  chromium,
  newPage,
  open,
  clinicSignIn,
  operatorSignIn,
  runtimeErrors,
} = require("./governance-browser.cjs");
const base = "http://localhost:3477";
const zone = "Africa/Harare";
const dayInClinic = (value) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(value);
const ws = "a76e13ab-2d32-4564-9b85-13000000002d";
const day = dayInClinic(new Date()),
  dir = path.resolve(".medbook", "clinic-sessions", day);
const out = path.join(dir, "technical-check");
const read = async (name) =>
  JSON.parse(await fs.readFile(path.join(dir, name), "utf8"));
async function priorRecord(name) {
  try {
    return JSON.parse(await fs.readFile(path.join(out, name), "utf8"));
  } catch (e) {
    if (e.code === "ENOENT") return null;
    throw e;
  }
}
async function participantBookings(client, patients) {
  const result = await client.query(
    "SELECT count(*)::int AS n FROM appointments WHERE workspace_id=$1 AND patient_id=ANY($2::text[])",
    [ws, patients.map((a) => a.id)],
  );
  return result.rows[0].n;
}

async function connectClinic() {
  const [pid, password] = await Promise.all([
    fs.readFile(path.join(dir, "postgres", "postmaster.pid"), "utf8"),
    fs.readFile(path.join(dir, "local.key"), "utf8"),
  ]);
  const port = Number(pid.split(/\r?\n/)[3]);
  assert.ok(port > 0 && port <= 65535);
  const c = new Client({
    host: "127.0.0.1",
    port,
    database: "postgres",
    user: "medbook",
    password,
  });
  await c.connect();
  try {
    assert.equal(
      await fs.realpath(
        (await c.query("SHOW data_directory")).rows[0].data_directory,
      ),
      await fs.realpath(path.join(dir, "postgres")),
    );
    assert.ok(
      (await c.query("SELECT pg_try_advisory_lock(682444,1729) AS owned"))
        .rows[0].owned,
      "A technical check is already running.",
    );
    return c;
  } catch (e) {
    await c.end();
    throw e;
  }
}
async function technicalVisit(c) {
  const { rows } = await c.query(
    "SELECT reference,status,payment,amount_cents,currency,clinic,doctor,starts_at FROM appointment_detail WHERE workspace_id=$1 AND patient_id='technical-patient' ORDER BY created_at",
    [ws],
  );
  assert.ok(
    rows.length <= 1,
    "The technical account must have only one rehearsal visit.",
  );
  return rows[0];
}
async function publicBooking(p, patient) {
  await open(p, base, "/");
  await p.getByRole("searchbox").first().fill("Nyasha Gondo");
  await p.getByRole("button", { name: "Find a doctor", exact: true }).click();
  const profile = "/clinics/milton-park-medical-rooms/dr-nyasha-gondo";
  await p
    .locator('a[href^="' + profile + '"]')
    .filter({ visible: true })
    .first()
    .click();
  await p.getByRole("heading", { name: "Dr. Nyasha Gondo" }).waitFor();
  const cta = p
    .getByRole("link", { name: "Book appointment", exact: true })
    .filter({ visible: true })
    .first();
  const destination = await cta.getAttribute("href");
  await cta.click();
  await p.waitForURL(
    (u) =>
      u.pathname === "/access" && u.searchParams.get("next") === destination,
  );
  await p.getByLabel("Email address").fill(patient.email);
  await p.getByLabel("Password", { exact: true }).fill(patient.password);
  await p.getByRole("button", { name: "Sign in", exact: true }).click();
  await p.waitForURL((u) => u.pathname === "/doctors/dr-nyasha-gondo/book");
  await p.locator('input[name="time"]:enabled').first().check();
  await p
    .getByRole("button", { name: "Review appointment", exact: true })
    .click();
  await p.getByRole("heading", { name: "Review your appointment" }).waitFor();
  assert.ok((await p.locator("main").innerText()).includes("US$35"));
  await p
    .getByRole("button", { name: "Confirm appointment", exact: true })
    .click();
  await p.waitForURL(
    (u) => u.pathname === "/appointments" && u.searchParams.has("ref"),
  );
  const ref = new URL(p.url()).searchParams.get("ref");
  await p
    .getByText("Ref. " + ref, { exact: true })
    .first()
    .waitFor();
  return ref;
}
async function checkRoles(pages, visit, status, capture = false) {
  const { reference: ref, starts_at: at } = visit,
    date = dayInClinic(at);
  const clock = new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: zone,
    hour12: false,
  }).format(at);
  for (const [role, page] of Object.entries(pages)) {
    let panel;
    if (role === "patient") {
      await open(page, base, "/appointments");
      await page
        .locator('a[href="/appointments/' + ref + '"]')
        .filter({ visible: true })
        .first()
        .click();
      await page.waitForURL((u) => u.pathname === "/appointments/" + ref);
      panel = page.locator("article.pf-record");
      assert.equal(
        Date.parse(
          await panel.locator("time").first().getAttribute("datetime"),
        ),
        at.getTime(),
      );
    } else if (role === "reception") {
      await open(page, base, "/reception?date=" + date);
      await page
        .locator('a[href="/reception/visits/' + ref + '"]')
        .filter({ visible: true })
        .first()
        .click();
      await page.waitForURL((u) => u.pathname === "/reception/visits/" + ref);
      panel = page.locator(".desk-page");
      await panel.getByText(ref, { exact: true }).waitFor();
    } else {
      if (role === "owner") {
        await open(
          page,
          base,
          "/practice/calendar?branch=pilot-clinic&view=day&date=" + date,
        );
        await page
          .getByRole("link", { name: new RegExp(ref) })
          .filter({ visible: true })
          .first()
          .click();
      } else {
        await open(page, base, "/doctor/schedule");
        const scheduleDay = new Intl.DateTimeFormat("en-GB", {
          timeZone: zone,
          day: "2-digit",
          month: "short",
          year: "numeric",
        }).format(at);
        await page
          .getByRole("button", { name: scheduleDay, exact: true })
          .click();
        await page
          .getByRole("list", { name: "Time slots" })
          .getByRole("button", { name: /Technical Check/ })
          .click();
        await page.waitForURL((u) => u.searchParams.get("ref") === ref);
      }
      panel = page.locator("#appointment-details");
    }
    await panel.getByText(status, { exact: true }).first().waitFor();
    const content = await panel.innerText();
    for (const text of [ref, clock, "US$35", "Due at clinic"])
      assert.ok(content.includes(text), role + " must show " + text);
    await page
      .getByText("Milton Park Medical Rooms", { exact: true })
      .filter({ visible: true })
      .first()
      .waitFor();
    if (capture) {
      await panel.scrollIntoViewIfNeeded();
      await page.screenshot({
        path: path.join(out, role + ".png"),
        animations: "disabled",
      });
    }
    assert.deepEqual(runtimeErrors.get(page), [], role + " runtime");
  }
}
async function main() {
  const c = await connectClinic();
  let browser;
  try {
    const [roster, platform] = await Promise.all([
      read("session-accounts.local.json"),
      read("platform-accounts.json"),
    ]);
    const account = (code) => {
      const a = roster.find((m) => m.card === code);
      assert.ok(a?.email.endsWith("@example.test"));
      return a;
    };
    const patients = roster.filter((m) => /^P[1-5]$/.test(m.card));
    assert.equal(patients.length, 5);
    assert.equal(new Set(roster.map((a) => a.password)).size, roster.length);
    const ready = await c.query(
      "SELECT count(*)::int AS n FROM pilot_logins l JOIN accounts a ON (a.workspace_id,a.id)=(l.workspace_id,l.account_id) WHERE l.workspace_id=$1 AND l.account_id=ANY($2::text[]) AND a.role='patient' AND a.disabled_at IS NULL AND l.email_verified_at IS NOT NULL AND l.password_hash IS NOT NULL",
      [ws, patients.map((a) => a.id)],
    );
    assert.equal(ready.rows[0].n, 5);
    const participantBookingsAtStart = await participantBookings(c, patients);
    await fs.mkdir(out, { recursive: true });
    browser = await chromium.launch({ channel: "chrome" });
    for (const member of patients) {
      const page = await newPage(browser, base);
      await clinicSignIn(page, base, member, member.password, "/appointments");
      await page
        .getByRole("heading", { name: "My appointments", exact: true })
        .waitFor();
      await page.context().close();
    }
    const pages = {};
    for (const name of ["patient", "reception", "doctor", "owner"])
      pages[name] = await newPage(browser, base, {
        viewport: { width: name === "patient" ? 390 : 1280, height: 900 },
      });
    let visit = await technicalVisit(c);
    const existing = await priorRecord("result.json");
    if (existing)
      assert.equal(
        existing.reference,
        visit?.reference,
        "The previous evidence belongs to a different diary.",
      );
    const resumed = Boolean(visit);
    if (!visit) {
      const ref = await publicBooking(pages.patient, account("TECH"));
      await fs.writeFile(
        path.join(out, "public-booking.json"),
        JSON.stringify({
          reference: ref,
          receiptReachedAt: new Date().toISOString(),
        }) + "\n",
        { mode: 0o600 },
      );
      visit = await technicalVisit(c);
      assert.equal(visit.reference, ref);
    } else
      await clinicSignIn(
        pages.patient,
        base,
        account("TECH"),
        account("TECH").password,
        "/appointments/" + visit.reference,
      );
    assert.equal(visit.clinic, "Milton Park Medical Rooms");
    assert.equal(visit.doctor, "Dr. Nyasha Gondo");
    assert.equal(visit.amount_cents, 3500);
    assert.equal(visit.currency, "USD");
    assert.equal(visit.payment, "due");
    for (const [role, code, route] of [
      ["reception", "DESK", "/reception"],
      ["doctor", "DOCTOR", "/doctor/schedule"],
      ["owner", "OWNER", "/practice/calendar"],
    ]) {
      const user = account(code);
      await clinicSignIn(pages[role], base, user, user.password, route);
    }
    const states = {
      confirmed: "Confirmed",
      checked_in: "Checked in",
      completed: "Completed",
    };
    assert.ok(
      visit.status in states,
      "The technical appointment is no longer available for this rehearsal.",
    );
    const observed = [visit.status];
    await checkRoles(pages, visit, states[visit.status], true);
    if (dayInClinic(visit.starts_at) === day) {
      for (const [from, to, action, confirm] of [
        ["confirmed", "checked_in", "Check in patient", "Confirm check-in"],
        ["checked_in", "completed", "Complete visit", "Confirm completion"],
      ]) {
        if (visit.status !== from) continue;
        await pages.reception
          .getByRole("button", { name: action, exact: true })
          .click();
        await pages.reception
          .getByRole("button", { name: confirm, exact: true })
          .click();
        await pages.reception
          .getByText(states[to], { exact: true })
          .first()
          .waitFor();
        visit = await technicalVisit(c);
        assert.equal(visit.status, to);
        observed.push(to);
        await checkRoles(pages, visit, states[to], true);
      }
    }
    const paid = (
      await c.query(
        "SELECT invoice_number FROM billing_receipts WHERE workspace_id=$1 ORDER BY invoice_number LIMIT 1",
        [ws],
      )
    ).rows[0];
    assert.ok(paid);
    await open(
      pages.owner,
      base,
      "/practice/billing/invoices/" +
        encodeURIComponent(paid.invoice_number) +
        "/receipt",
    );
    await pages.owner
      .getByRole("heading", { name: "Payment receipt", exact: true })
      .waitFor();
    const reviewer = platform.accounts.find((a) =>
      a.roles.includes("verification"),
    );
    const ops = await newPage(browser, base);
    await operatorSignIn(ops, base, reviewer, platform.password);
    await open(ops, base, "/platform/verification/" + platform.caseId);
    await ops.getByRole("heading", { name: "Dr. Nyasha Gondo" }).waitFor();
    await ops
      .getByText(/fictional-rdg-202/i)
      .first()
      .waitFor();
    const amounts = await c.query(
      "SELECT (SELECT count(*)::int FROM payments WHERE workspace_id=$1 AND reference=$2) payments,(SELECT count(*)::int FROM appointment_notifications WHERE workspace_id=$1 AND reference=$2 AND kind='confirmation' AND channel='in_app') confirmations",
      [ws, visit.reference],
    );
    assert.deepEqual(amounts.rows[0], { payments: 1, confirmations: 1 });
    const checkedAt = new Date().toISOString();
    const bookingProof = await priorRecord("public-booking.json");
    const report = {
      checkedAt,
      firstVerifiedAt:
        existing?.firstVerifiedAt ?? existing?.checkedAt ?? checkedAt,
      completedChecks: (existing?.completedChecks ?? (existing ? 1 : 0)) + 1,
      reusedTechnicalVisit: resumed,
      fixture: "Fictional technical rehearsal only",
      sessionDay: day,
      reference: visit.reference,
      branch: visit.clinic,
      practitioner: visit.doctor,
      visitAt: visit.starts_at.toISOString(),
      fee: { cents: 3500, currency: "USD", method: "clinic", status: "due" },
      observedStates: [
        ...new Set([...(existing?.observedStates ?? []), ...observed]),
      ],
      statesCheckedThisRun: observed,
      finalState: visit.status,
      rolesChecked: Object.keys(pages),
      verifiedPatientCards: 5,
      participantDiariesOpened: patients.length,
      participantBookingsAtStart,
      participantBookingsAtEnd: await participantBookings(c, patients),
      practiceReceiptReadable: true,
      reviewerCaseReadable: true,
      sameDayAttendance: visit.status === "completed",
      ...amounts.rows[0],
    };
    if (bookingProof?.reference === visit.reference)
      report.publicReceiptReachedAt = bookingProof.receiptReachedAt;
    await fs.writeFile(
      path.join(out, "result.json"),
      JSON.stringify(report, null, 2) + "\n",
      { mode: 0o600 },
    );
    console.log(
      "Local technical rehearsal",
      report.reference,
      report.finalState,
      "across four roles. Evidence:",
      path.join(out, "result.json"),
    );
  } finally {
    if (browser) await browser.close();
    await c.end();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
