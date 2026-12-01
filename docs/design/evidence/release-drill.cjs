const assert = require("node:assert/strict");
const test = require("node:test");
const { createServer } = require("node:http");
const { once } = require("node:events");
const { randomUUID, randomBytes } = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");
const next = require("next");
const { chromium, newPage } = require("./governance-browser.cjs");
const {
  transaction,
  db,
  closePool,
} = require("../../../lib/booking/database.ts");
const { provisionClinic } = require("../../../lib/booking/provision.ts");
const { activateAccount } = require("../../../lib/booking/identity.ts");
const { restoreDrill } = require("./release-restore.cjs");
const roster = require("../../../scripts/pilot-clinic.example.json");
const resultsDir =
  process.env.MEDBOOK_QA_OUTPUT || path.join(__dirname, "release");

function timings(values) {
  const sorted = values.map(Math.round).sort((a, b) => a - b);
  const percentile = (p) => sorted[Math.ceil(sorted.length * p) - 1];
  return {
    samples: sorted.length,
    medianMs: percentile(0.5),
    p95Ms: percentile(0.95),
    maxMs: sorted.at(-1),
  };
}

async function provision(index) {
  const clinic = structuredClone(roster);
  clinic.workspace = randomUUID();
  clinic.clinic = "Fictional rehearsal practice " + index;
  clinic.ownerAccountId = "coordinator";
  clinic.doctor.slug = "fictional-doctor-" + index;
  clinic.doctor.weekdays = [1, 2, 3, 4, 5, 6, 7];
  clinic.doctor.times = [
    "09:00",
    "09:30",
    "10:00",
    "10:30",
    "11:00",
    "11:30",
    "12:00",
    "12:30",
    "13:00",
    "13:30",
    "14:00",
    "14:30",
  ];
  clinic.members.push({
    id: "patient-two",
    role: "patient",
    name: "Second fictional patient",
  });
  for (const m of clinic.members)
    m.email = m.id + "." + clinic.workspace + "@example.test";
  const invites = await transaction((c) => provisionClinic(c, clinic));
  const patients = [];
  for (const m of clinic.members.filter((m) => m.role === "patient")) {
    const invite = invites.find((v) => v.email === m.email);
    const session = await activateAccount(
      invite.code,
      randomBytes(24).toString("hex"),
    );
    assert.equal(session?.role, "patient");
    // The load sample starts with enrolled, verified users; identity links are covered in the route suite.
    await db().query(
      "UPDATE pilot_logins SET email_verified_at=now() WHERE workspace_id=$1 AND account_id=$2",
      [clinic.workspace, m.id],
    );
    patients.push({
      workspace: clinic.workspace,
      account: m.id,
      name: m.name,
      role: m.role,
      demo: false,
      token: session.token,
      slug: clinic.doctor.slug,
    });
  }
  return { clinic, patients };
}

async function serve() {
  const server = createServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const port = server.address().port,
    origin = "http://127.0.0.1:" + port;
  const app = next({ dev: false, hostname: "127.0.0.1", port });
  let measuring = false;
  const writes = [];
  try {
    await app.prepare();
    const handler = app.getRequestHandler();
    server.on("request", (req, res) => {
      if (
        measuring &&
        req.method === "POST" &&
        /^\/doctors\/fictional-doctor-[0-9]+\/book(?:\?|$)/.test(req.url)
      ) {
        const start = performance.now();
        res.once("finish", () =>
          writes.push({
            ms: performance.now() - start,
            status: res.statusCode,
          }),
        );
      }
      handler(req, res);
    });
    return {
      origin,
      writes,
      measure: (flag) => {
        measuring = flag;
      },
      async close() {
        await new Promise((resolve) => server.close(resolve));
        await app.close();
      },
    };
  } catch (e) {
    await new Promise((resolve) => server.close(resolve));
    await app.close();
    throw e;
  }
}

async function openCheckout(item, origin, day = 1, choice = 0) {
  const { page, person } = item;
  await page.goto(origin + "/doctors/" + person.slug + "/book");
  await page
    .getByRole("heading", { name: "Book an appointment", exact: true })
    .waitFor();
  await page.locator('input[name="date"]').nth(day).check();
  await page.locator('input[name="time"]:enabled').nth(choice).check();
  await page
    .getByRole("button", { name: "Review appointment", exact: true })
    .click();
  await page
    .getByRole("heading", { name: "Review your appointment" })
    .waitFor();
}

async function confirmed(page, button = "Confirm appointment", recordResponse) {
  const submit = page.getByRole("button", { name: button, exact: true });
  if (recordResponse) {
    const bookingPath = new URL(page.url()).pathname;
    const [response] = await Promise.all([
      page.waitForResponse(
        (r) =>
          r.request().method() === "POST" &&
          new URL(r.url()).pathname === bookingPath,
      ),
      submit.click(),
    ]);
    const body = await response.body();
    assert.equal(response.status(), 200);
    assert.match(
      response.headers()["x-action-redirect"] ?? "",
      /^\/appointments\?ref=MB-[A-Z0-9]+;push$/,
    );
    recordResponse({
      bytes: body.length,
      slotRecords: (
        body.toString("utf8").match(/"visit_type_id":"[^"]+","starts_at":/g) ||
        []
      ).length,
    });
  } else {
    await submit.click();
  }
  await page.waitForURL(
    (u) => u.pathname === "/appointments" && u.searchParams.has("ref"),
  );
  const ref = new URL(page.url()).searchParams.get("ref");
  assert.match(ref, /^MB-[A-Z0-9]+$/);
  await page
    .getByText("Ref. " + ref, { exact: true })
    .first()
    .waitFor();
  return ref;
}

async function readSample(origin, item, route) {
  const start = performance.now();
  const result = await fetch(origin + route, {
    headers: { cookie: "medbook_session=" + item.person.token },
    redirect: "manual",
  });
  assert.equal(result.status, 200);
  assert.match(result.headers.get("cache-control") || "", /no-store/);
  const html = await result.text();
  assert.ok(
    html.includes(
      route === "/appointments" ? "My appointments" : "Find a doctor",
    ),
  );
  assert.ok(!html.includes('name="password"'));
  return performance.now() - start;
}

test(
  "pilot-sized browser bookings, lost acknowledgement and clean-cluster restore",
  { timeout: 300000 },
  async (t) => {
    const source = new URL(process.env.DATABASE_URL || "about:blank");
    assert.equal(process.env.MEDBOOK_TEST_RELEASE, "isolated");
    assert.equal(source.hostname, "127.0.0.1");
    assert.equal(process.env.MEDBOOK_EMAIL_MODE, "preview");
    assert.equal(process.env.PAYNOW_MODE, "simulator");
    const clinics = [];
    for (let i = 1; i <= 3; i++) clinics.push(await provision(i));
    const app = await serve();
    let browser;
    let closed = false;
    async function closeWeb() {
      if (closed) return;
      if (browser) await browser.close();
      await app.close();
      closed = true;
    }
    t.after(async () => {
      await closeWeb();
      await closePool();
    });
    browser = await chromium.launch({ channel: "chrome" });
    const users = [];
    for (const { patients } of clinics) {
      for (const person of patients) {
        const page = await newPage(browser, app.origin);
        await page.context().addCookies([
          {
            name: "medbook_session",
            value: person.token,
            url: app.origin,
            httpOnly: true,
            sameSite: "Lax",
          },
        ]);
        users.push({ page, person });
      }
    }
    const routes = ["/doctors", "/appointments"];
    const emptySample = () => Object.fromEntries(routes.map((r) => [r, []]));
    const warmup = emptySample(),
      reads = emptySample();
    async function readWave(wave, sample) {
      await Promise.all(
        users.map(async (u, i) => {
          const route = routes[(wave + i) % 2];
          sample[route].push(await readSample(app.origin, u, route));
        }),
      );
    }
    const refs = [],
      responseBodies = [];
    for (let round = 0; round < 4; round++) {
      await Promise.all(
        users.map((u, i) => openCheckout(u, app.origin, 1, i % 2)),
      );
      app.measure(true);
      refs.push(
        ...(await Promise.all(
          users.map((u) =>
            confirmed(u.page, "Confirm appointment", (body) =>
              responseBodies.push(body),
            ),
          ),
        )),
      );
      app.measure(false);
      if (round === 0) {
        // Each of the six patients has a real receipt in their diary during the read workload.
        for (let wave = 0; wave < 2; wave++) await readWave(wave, warmup);
        for (let wave = 0; wave < 30; wave++) await readWave(wave, reads);
      }
    }
    assert.equal(refs.length, 24);
    assert.equal(new Set(refs).size, 24);
    assert.equal(app.writes.length, 24);
    assert.ok(app.writes.every((w) => w.status === 200));
    assert.ok(
      responseBodies.every((r) => r.slotRecords === 0),
      "A successful confirmation must not send the picker again",
    );
    // Deliver a normal confirmation to the server and drop just its acknowledgement.
    const first = users[0];
    await openCheckout(first, app.origin, 2);
    const url = first.page.url();
    let discarded = 0;
    const dropAcknowledgement = async (route) => {
      if (discarded || route.request().method() !== "POST")
        return route.fallback();
      const answer = await route.fetch();
      assert.equal(answer.status(), 200);
      assert.match(
        answer.headers()["x-action-redirect"] ?? "",
        /^\/appointments\?ref=MB-[A-Z0-9]+;push$/,
      );
      discarded++;
      await route.abort("failed");
    };
    await first.page.route(url, dropAcknowledgement);
    await first.page
      .getByRole("button", { name: "Confirm appointment", exact: true })
      .click();
    await first.page
      .getByRole("button", { name: "Retry confirmation" })
      .waitFor();
    const persisted = await db().query(
      "SELECT reference FROM appointments WHERE workspace_id=$1 AND patient_id=$2 AND NOT(reference=ANY($3::text[]))",
      [first.person.workspace, first.person.account, refs],
    );
    assert.equal(discarded, 1);
    assert.equal(persisted.rowCount, 1);
    await first.page.unroute(url, dropAcknowledgement);
    const reference = await confirmed(first.page, "Retry confirmation");
    assert.equal(reference, persisted.rows[0].reference);
    const integrity = await db().query(
      "SELECT (SELECT count(*)::int FROM appointments) visits,(SELECT count(*)::int FROM payments) payments,(SELECT count(*)::int FROM appointment_notifications WHERE kind='confirmation' AND channel='in_app') confirmations",
    );
    assert.deepEqual(integrity.rows[0], {
      visits: 25,
      payments: 25,
      confirmations: 25,
    });
    const {
      rows: [extraSlot],
    } = await db().query(
      "SELECT s.id,p.slug FROM practice_slot_options s JOIN doctor_profiles p ON (p.workspace_id,p.doctor_id)=(s.workspace_id,s.doctor_id) WHERE s.workspace_id=$1 AND s.offered AND s.free ORDER BY starts_at DESC LIMIT 1",
      [first.person.workspace],
    );
    await closeWeb();
    const actor = (account, role) => ({
      workspace: first.person.workspace,
      account,
      role,
      name: "Fictional " + role,
      demo: false,
    });
    const recovery = await restoreDrill({
      source,
      reference,
      extraSlot,
      reviewWorkspace: clinics[2].clinic.workspace,
      subjects: {
        patient: actor(first.person.account, "patient"),
        doctor: actor("clinician", "doctor"),
        admin: actor("coordinator", "admin"),
      },
    });
    const evidence = {
      observedAt: new Date().toISOString(),
      environment:
        "Disposable loopback PostgreSQL, optimized Next.js and Chromium. Fictional practices using pay at clinic.",
      workload: {
        practices: 3,
        authenticatedPatients: 6,
        maxSimultaneousRequests: 6,
        warmupWaves: 2,
        readWaves: 30,
        appointmentsPerPatientDuringReads: 1,
        bookingWaves: 4,
        method:
          "Warm HTTP reads through the final response body. Booking POST received to response finish, excluding the subsequent receipt navigation.",
      },
      initialReads: Object.fromEntries(
        routes.map((r) => [r, timings(warmup[r])]),
      ),
      reads: Object.fromEntries(routes.map((r) => [r, timings(reads[r])])),
      writes: timings(app.writes.map((w) => w.ms)),
      bookingResponses: {
        minBytes: Math.min(...responseBodies.map((r) => r.bytes)),
        maxBytes: Math.max(...responseBodies.map((r) => r.bytes)),
        minSlotRecords: Math.min(...responseBodies.map((r) => r.slotRecords)),
        maxSlotRecords: Math.max(...responseBodies.map((r) => r.slotRecords)),
      },
      bookingWaveTimings: [0, 1, 2, 3].map((i) =>
        timings(app.writes.slice(i * 6, (i + 1) * 6).map((w) => w.ms)),
      ),
      allReceiptReferencesDistinct: true,
      lostAcknowledgementRecovered: true,
      ...integrity.rows[0],
      recovery,
    };
    evidence.targets = {
      readP95Under500ms: routes.every((r) => evidence.reads[r].p95Ms < 500),
      bookingWriteP95Under1000ms: evidence.writes.p95Ms < 1000,
    };
    await fs.mkdir(resultsDir, { recursive: true });
    await fs.writeFile(
      path.join(resultsDir, "load-and-restore.json"),
      JSON.stringify(evidence, null, 2) + "\n",
    );
    console.log("Load and restore", JSON.stringify(evidence));
  },
);
