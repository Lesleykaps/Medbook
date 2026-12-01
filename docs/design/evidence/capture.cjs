// Run from the checkout after npm run build: node --import tsx docs/design/evidence/capture.cjs
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { randomUUID, randomBytes } = require("node:crypto");
const { once } = require("node:events");
const { createServer } = require("node:http");
const { gzipSync } = require("node:zlib");
const { execFileSync } = require("node:child_process");
const next = require("next");
const { chromium, firefox, webkit } = require(
  process.env.MEDBOOK_AUDIT_PLAYWRIGHT ||
    path.resolve(".medbook/browser-tools/node_modules/playwright-core"),
);
const evidence = __dirname;
const captureSet = process.env.MEDBOOK_AUDIT_SET || "before";
const checkReturnLinks = process.env.MEDBOOK_AUDIT_RETURN_LINKS === "1";
assert.ok(["before", "after"].includes(captureSet));
const images = path.join(evidence, captureSet),
  checks = path.join(evidence, "checks");
for (const folder of [images, checks])
  fs.mkdirSync(folder, { recursive: true });
const record = {
  commit: execFileSync("git", ["rev-parse", "HEAD"], {
    encoding: "utf8",
  }).trim(),
  set: captureSet,
  synthetic: true,
  started: new Date().toISOString(),
  screens: {},
  flows: [],
  performance: [],
  browsers: [],
  warnings: [],
};
const save = () =>
  fs.writeFileSync(
    path.join(
      checks,
      captureSet + (checkReturnLinks ? "-return-links.json" : "-browser.json"),
    ),
    JSON.stringify(record, null, 2) + "\n",
  );
const widths = [320, 360, 390, 768, 1024, 1280, 1440, 1920];
const modes = new Map([
  [390, "mobile"],
  [768, "tablet"],
  [1440, "desktop"],
]);
let origin,
  stage = "initialization";
const safeError = (e) =>
  String(e.message || e)
    .split("Call log:")[0]
    .replace(/(?:invite=|postgres(?:ql)?:\/\/)[^\s)]+/gi, "[private]")
    .slice(0, 240);
async function newContext(browser, options = {}) {
  const ctx = await browser.newContext({
    locale: "en-GB",
    timezoneId: "Africa/Harare",
    reducedMotion: "reduce",
    viewport: { width: 1440, height: 900 },
    ...options,
  });
  await ctx.route("**/*", (route) => {
    const u = new URL(route.request().url());
    const remoteImage =
      u.pathname === "/_next/image" &&
      /^https?:/.test(u.searchParams.get("url") || "");
    return u.origin === origin && !remoteImage
      ? route.continue()
      : route.abort();
  });
  return ctx;
}
async function at(page, route) {
  await page.goto(origin + route, { waitUntil: "networkidle" });
}
async function snapshot(page, name, role, description) {
  if (
    checkReturnLinks &&
    !["24-cancelled-link", "25-register-bookmark"].includes(name)
  )
    return;
  stage = "capture " + name;
  const item = {
    role,
    description,
    route: new URL(page.url()).pathname,
    viewports: {},
    axe: {},
  };
  record.screens[name] = item;
  for (const width of widths) {
    const height = width < 700 ? 844 : width === 768 ? 1024 : 900;
    await page.setViewportSize({ width, height });
    await page.evaluate(async () => {
      await document.fonts.ready;
      await new Promise((r) =>
        requestAnimationFrame(() => requestAnimationFrame(r)),
      );
    });
    const m = await page.evaluate(() => {
      const nodes = [
        ...document.querySelectorAll(
          "a[href],button,input:not([type=hidden]),select,textarea,summary,[role=button]",
        ),
      ].filter(
        (x) =>
          x.getBoundingClientRect().width > 0 &&
          x.getBoundingClientRect().height > 0,
      );
      return {
        bodyWidth: document.documentElement.scrollWidth,
        viewport: innerWidth,
        controls: nodes.length,
        smallTouchControls: nodes
          .filter((node) => {
            const targets = [node, ...Array.from(node.labels ?? [])];
            return targets.every((target) => {
              const box = target.getBoundingClientRect();
              return Math.min(box.width, box.height) < 44;
            });
          })
          .map(
            (node) =>
              node.tagName.toLowerCase() +
              (node.classList[0] ? "." + node.classList[0] : ""),
          ),
        under44: nodes.filter(
          (x) =>
            Math.min(
              x.getBoundingClientRect().width,
              x.getBoundingClientRect().height,
            ) < 44,
        ).length,
      };
    });
    item.viewports[width] = m;
    if (modes.has(width)) {
      const file = name + "-" + modes.get(width) + ".png";
      await page.screenshot({
        path: path.join(images, file),
        fullPage: true,
        animations: "disabled",
      });
      m.image = file;
    }
    if (width === 390 || width === 1440) {
      await page.addScriptTag({ path: require.resolve("axe-core/axe.min.js") });
      item.axe[width] = await page.evaluate(async () => {
        const r = await axe.run(document, {
          runOnly: {
            type: "tag",
            values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"],
          },
        });
        return {
          passes: r.passes.length,
          incomplete: r.incomplete.map((i) => i.id),
          violations: r.violations.map((v) => ({
            id: v.id,
            impact: v.impact,
            nodes: v.nodes.length,
            example: v.nodes[0]?.target,
            help: v.helpUrl,
          })),
        };
      });
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  save();
  console.log("Captured " + name);
}
async function performanceSample(browser, route) {
  const ctx = await newContext(browser, {
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  try {
    const p = await ctx.newPage(),
      c = await ctx.newCDPSession(p);
    await c.send("Network.enable");
    await c.send("Network.setCacheDisabled", { cacheDisabled: true });
    await c.send("Network.emulateNetworkConditions", {
      offline: false,
      latency: 150,
      downloadThroughput: 1600000 / 8,
      uploadThroughput: 750000 / 8,
    });
    await c.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    await p.addInitScript(() => {
      window.mbLab = { lcp: null, cls: 0 };
      new PerformanceObserver((l) => {
        for (const e of l.getEntries()) window.mbLab.lcp = e.startTime;
      }).observe({ type: "largest-contentful-paint", buffered: true });
      new PerformanceObserver((l) => {
        for (const e of l.getEntries())
          if (!e.hadRecentInput) window.mbLab.cls += e.value;
      }).observe({ type: "layout-shift", buffered: true });
    });
    const js = [];
    p.on("response", (res) => {
      if (new URL(res.url()).pathname.endsWith(".js"))
        js.push(
          res
            .body()
            .then((b) => gzipSync(b).length)
            .catch(() => 0),
        );
    });
    await at(p, route);
    await p.evaluate(() => document.fonts.ready);
    const data = await p.evaluate(() => ({
      ...window.mbLab,
      htmlTTFB: performance.getEntriesByType("navigation")[0].responseStart,
      encodedJs: performance
        .getEntriesByType("resource")
        .filter((e) => new URL(e.name).pathname.endsWith(".js"))
        .reduce((n, e) => n + e.encodedBodySize, 0),
    }));
    record.performance.push({
      route,
      ...data,
      gzipJs: (await Promise.all(js)).reduce((a, b) => a + b, 0),
    });
    save();
  } finally {
    await ctx.close();
  }
}
async function main() {
  const { default: EmbeddedPostgres } = await import("embedded-postgres");
  const { migrate } = await import("../../../scripts/migrate.mjs");
  const workspace = randomUUID(),
    pw = randomBytes(24).toString("hex");
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "medbook-prd-audit-"));
  const probe = createServer();
  probe.listen(0, "127.0.0.1");
  await once(probe, "listening");
  const port = probe.address().port;
  await new Promise((r) => probe.close(r));
  const pg = new EmbeddedPostgres({
    databaseDir: path.join(tmp, "pg"),
    user: "audit",
    password: pw,
    port,
    persistent: true,
    autoRehydrateSymlinks: true,
    authMethod: "scram-sha-256",
    initdbFlags: ["--encoding=UTF8", "--locale=C"],
    postgresFlags: ["-h", "127.0.0.1"],
    onLog: () => {},
    onError: () => {},
  });
  await pg.initialise();
  await pg.start();
  let app, server, browser;
  const {
    closePool,
    db,
    transaction,
  } = require("../../../lib/booking/database");
  try {
    Object.assign(process.env, {
      DATABASE_URL:
        "postgres://audit:" + pw + "@127.0.0.1:" + port + "/postgres",
      MEDBOOK_LOCAL_PREVIEW: "0",
      MEDBOOK_EMAIL_MODE: "preview",
      MEDBOOK_WORKER_MODE: "local-audit",
      PAYNOW_MODE: "",
      PAYNOW_INTEGRATION_ID: "",
      PAYNOW_INTEGRATION_KEY: "",
      PAYNOW_PUBLIC_BASE_URL: "",
      RESEND_API_KEY: "",
      NEXT_TELEMETRY_DISABLED: "1",
    });
    await migrate(process.env.DATABASE_URL);
    const roster = JSON.parse(
      fs.readFileSync("scripts/pilot-clinic.example.json", "utf8"),
    );
    roster.workspace = workspace;
    roster.clinic = "Fictional Audit Clinic";
    const { provisionClinic } = require("../../../lib/booking/provision");
    const invites = await transaction((c) => provisionClinic(c, roster));
    const webProbe = createServer();
    webProbe.listen(0, "127.0.0.1");
    await once(webProbe, "listening");
    const webPort = webProbe.address().port;
    await new Promise((r) => webProbe.close(r));
    app = next({ dev: false, hostname: "127.0.0.1", port: webPort });
    await app.prepare();
    server = createServer(app.getRequestHandler());
    server.listen(webPort, "127.0.0.1");
    await once(server, "listening");
    origin = "http://127.0.0.1:" + webPort;
    browser = await chromium.launch({ channel: "chrome", headless: true });
    record.browser = browser.version();
    const guest = await newContext(browser),
      g = await guest.newPage();
    await at(g, "/");
    await snapshot(g, "01-home", "guest", "Public homepage and search");
    await g.keyboard.press("Tab");
    const skip = await g.locator(":focus").innerText();
    await g.keyboard.press("Enter");
    record.flows.push({
      test: "Keyboard first tab and skip link",
      result:
        skip.trim() === "Skip to content" &&
        new URL(g.url()).hash === "#main-content"
          ? "pass"
          : "inspect",
      first: skip,
    });
    await at(g, "/doctors?q=Pilot");
    assert.equal(new URL(g.url()).pathname, "/access");
    assert.equal(new URL(g.url()).searchParams.get("next"), "/doctors?q=Pilot");
    await snapshot(
      g,
      "02-sign-in",
      "guest",
      "Clinic sign-in reached from search",
    );
    await at(g, "/access/activate");
    await snapshot(g, "03-activation", "guest", "Blank invitation activation");
    await at(g, "/not-a-medbook-page");
    await snapshot(g, "04-not-found", "guest", "Unmatched path");
    const pages = {},
      passwords = {};
    for (const i of invites) {
      stage = "activate " + i.role;
      const context = await newContext(browser);
      const p = await context.newPage();
      pages[i.role] = p;
      passwords[i.role] = randomBytes(24).toString("base64url");
      await at(p, "/access/activate#invite=" + i.code);
      await p.waitForFunction(
        () =>
          document.querySelector('input[name="invite"]')?.value.length === 64,
      );
      await p.getByLabel("New password").fill(passwords[i.role]);
      await p.getByRole("button", { name: "Activate and sign in" }).click();
      await p.waitForURL(
        (u) =>
          u.pathname ===
          {
            patient: "/",
            doctor: "/doctor/schedule",
            admin: "/admin/appointments",
          }[i.role],
      );
    }
    record.flows.push({
      test: "Activate separate patient, clinician and clinic administrator accounts",
      result: "pass",
    });
    const { patient, doctor, admin } = pages;
    await at(patient, "/");
    await snapshot(
      patient,
      "05-patient-home",
      "patient",
      "Clinic directory landing",
    );
    await at(patient, "/appointments");
    await snapshot(patient, "06-empty-visits", "patient", "No bookings");
    await at(patient, "/doctors?q=Pilot");
    await snapshot(patient, "07-directory", "patient", "Scoped doctor search");
    if (captureSet === "after" && !checkReturnLinks) {
      await patient.getByRole("combobox", { name: "Sort by" }).selectOption("fee");
      await patient.waitForURL((u) => u.searchParams.get("sort") === "fee");
      assert.equal(new URL(patient.url()).searchParams.get("q"), "Pilot");
      await patient.getByRole("searchbox").fill("");
      await patient.getByRole("button", { name: "Search", exact: true }).click();
      await patient.waitForURL((u) => !u.searchParams.get("q") && u.searchParams.get("sort") === "fee");
      record.flows.push({
        test: "Scoped search preserves the term on sort and sort on search",
        result: "pass",
      });
    }
    await at(patient, "/doctors?q=no-such-audit-provider");
    await snapshot(
      patient,
      "08-empty-search",
      "patient",
      "No matching providers",
    );
    await at(patient, "/doctors/pilot-clinician");
    await snapshot(
      patient,
      "09-profile",
      "patient",
      "Clinician identity, fee and booking entry",
    );
    await patient.getByRole("link", { name: "Book appointment", exact: true }).click();
    const time = patient.locator('input[name="time"]:enabled').first();
    await time.locator("..").click();
    await patient.getByRole("button", { name: "Review appointment" }).click();
    await snapshot(
      patient,
      "10-booking-review",
      "patient",
      "Selected time and pay-at-clinic summary",
    );
    await patient
      .getByRole("button", { name: "Confirm appointment", exact: true })
      .click();
    await patient.waitForURL(
      (u) => u.pathname === "/appointments" && u.searchParams.has("ref"),
    );
    const ref = new URL(patient.url()).searchParams.get("ref");
    assert.match(ref, /^MB-/);
    await snapshot(
      patient,
      "11-confirmation",
      "patient",
      "Confirmed appointment and payment due",
    );
    await at(patient, "/appointments");
    await snapshot(patient, "12-patient-visits", "patient", "Appointment list");
    await patient
      .getByRole("button", { name: "Cancel appointment", exact: true })
      .first()
      .click();
    await patient.getByRole("alertdialog").waitFor();
    await snapshot(
      patient,
      "13-cancel-dialog",
      "patient",
      "Cancellation decision",
    );
    await patient.keyboard.press("Escape");
    await patient.getByRole("alertdialog").waitFor({ state: "hidden" });
    // The dialog restores its initiating control on the next animation frame.
    await patient.locator(".pf-cancel-link:focus").waitFor({ timeout: 3000 });
    record.flows.push({
      test: "Cancel dialog Escape and focus restoration",
      result: (await patient
        .getByRole("button", { name: "Cancel appointment", exact: true })
        .first()
        .evaluate((e) => e === document.activeElement))
        ? "pass"
        : "inspect",
    });
    for (const [p, route, name, role] of [
      [doctor, "/doctor/schedule", "14-practitioner-schedule", "doctor"],
      [admin, "/admin/appointments", "15-reception-register", "clinic admin"],
    ]) {
      await at(p, route + "?ref=" + ref);
      const d = p.locator("#appointment-details");
      await d.getByText(ref, { exact: true }).waitFor();
      await d.getByText("Due at clinic", { exact: true }).waitFor();
      await snapshot(p, name, role, "Same appointment, focused staff detail");
    }
    record.flows.push({
      test: "Patient UI booking with matching doctor and reception details",
      result: "pass",
      appointments: (
        await db().query(
          "SELECT count(*)::int n FROM appointments WHERE workspace_id=$1",
          [workspace],
        )
      ).rows[0].n,
    });
    await at(doctor, "/doctor/availability");
    await snapshot(
      doctor,
      "16-doctor-hours",
      "doctor",
      "Weekly rules and days off",
    );
    await at(admin, "/admin/availability");
    await snapshot(
      admin,
      "17-clinic-hours",
      "clinic admin",
      "Scoped clinician schedule selection",
    );
    const touched = await guest.request.get(origin + "/appointments", {
      maxRedirects: 0,
    });
    assert.equal(touched.status(), 307);
    await at(patient, "/admin/appointments");
    assert.equal(new URL(patient.url()).pathname, "/");
    await at(doctor, "/doctor/earnings");
    assert.equal(new URL(doctor.url()).pathname, "/doctor/schedule");
    await at(admin, "/admin/analytics");
    assert.equal(new URL(admin.url()).pathname, "/admin/appointments");
    record.flows.push({
      test: "Guest redirect, wrong-role landing and protected demo routes",
      result: "pass",
    });
    await at(patient, "/appointments");
    await patient
      .getByRole("button", { name: "Cancel appointment", exact: true })
      .first()
      .click();
    await patient.getByRole("button", { name: "Confirm cancellation" }).click();
    await patient.getByText("Cancelled", { exact: true }).first().waitFor();
    await snapshot(
      patient,
      "18-cancelled",
      "patient",
      "Persisted cancellation and void payment",
    );
    const row = (
      await db().query(
        "SELECT a.status,p.status AS payment FROM appointments a JOIN payments p USING(workspace_id,reference) WHERE a.workspace_id=$1 AND a.reference=$2",
        [workspace, ref],
      )
    ).rows[0];
    assert.deepEqual(row, { status: "cancelled", payment: "void" });
    if (checkReturnLinks) {
      stage = "reopen saved visit and register links";
      await at(patient, "/appointments?ref=" + encodeURIComponent(ref));
      const message = await patient.getByRole("status").first().innerText();
      record.cancelledLink = {
        databaseVisit: row.status,
        databasePayment: row.payment,
        focusedBanner: message.replace(ref, "[fictional reference]"),
      };
      await snapshot(
        patient,
        "24-cancelled-link",
        "patient",
        "Reopen original confirmation link after pay-at-clinic cancellation",
      );
      await at(admin, "/admin/appointments?ref=MB-RETIRED-BOOKMARK");
      record.staleRegisterLink = {
        requestedReferenceAvailable: false,
        selectedDifferentVisit: await admin
          .locator("#appointment-details")
          .getByText(ref, { exact: true })
          .isVisible(),
      };
      await snapshot(
        admin,
        "25-register-bookmark",
        "clinic admin",
        "Open an obsolete clinic register bookmark",
      );
      if (captureSet === "after") {
        assert.equal(
          record.staleRegisterLink.selectedDifferentVisit,
          false,
          "An obsolete bookmark must never select a different appointment",
        );
        assert.match(message, /No payment is due at the clinic/i);
        assert.doesNotMatch(message, /test payment/i);
        await admin.getByRole("button", { name: new RegExp(ref) }).click();
        await admin
          .locator("#appointment-details")
          .getByText(ref, { exact: true })
          .waitFor();
        await at(doctor, "/doctor/schedule?ref=MB-RETIRED-BOOKMARK");
        await doctor
          .locator("#appointment-details")
          .getByText(/This appointment is unavailable/)
          .waitFor();
        record.flows.push({
          test: "Obsolete staff links recover without selecting a different patient; a valid row shows the matching visit",
          result: "pass",
        });
      }
      record.finished = new Date().toISOString();
      save();
      console.log("Return-link checks complete");
      return;
    }
    record.flows.push({
      test: "Patient cancels the visit; persisted clinic balance is void",
      result: "pass",
    });
    for (const [engine, label, options] of [
      [firefox, "Firefox", {}],
      [webkit, "WebKit", {}],
      [chromium, "Edge", { channel: "msedge" }],
    ]) {
      let alt;
      try {
        alt = await engine.launch({ headless: true, ...options });
        const ctx = await newContext(alt);
        const p = await ctx.newPage();
        await at(p, "/");
        await p.getByRole("link", { name: "Sign in", exact: true }).click();
        await p
          .getByLabel("Email address")
          .fill(roster.members.find((m) => m.role === "patient").email);
        await p.getByLabel("Password", { exact: true }).fill(passwords.patient);
        await p.getByRole("button", { name: "Sign in", exact: true }).click();
        await p.waitForURL((u) => u.pathname === "/");
        await at(p, "/appointments");
        await p.getByText(new RegExp(ref)).first().waitFor();
        record.browsers.push({
          label,
          version: alt.version(),
          result: "pass",
          scope: "homepage, form sign-in, saved patient appointment",
        });
        await ctx.close();
      } catch (e) {
        record.browsers.push({
          label,
          result: "unverified",
          reason: safeError(e),
        });
      } finally {
        if (alt) await alt.close();
        save();
      }
    }
    for (const route of ["/", "/access"])
      for (let trial = 0; trial < 3; trial++)
        await performanceSample(browser, route);
    await at(patient, "/appointments");
    const cache = (
      await patient.request.get(origin + "/appointments")
    ).headers()["cache-control"];
    await patient.getByRole("button", { name: "Sign out" }).click();
    await patient.waitForURL((u) => u.pathname === "/access");
    await at(patient, "/appointments");
    assert.equal(new URL(patient.url()).pathname, "/access");
    record.flows.push({
      test: "Signed-out revisit",
      result: "pass",
      cache: cache || "absent on local custom server",
    });
    process.env.MEDBOOK_LOCAL_PREVIEW = "1";
    stage = "start loopback demo";
    const demo = await newContext(browser),
      d = await demo.newPage();
    if (captureSet === "after") {
      stage = "local design gallery, network, keyboard and navigation fallback";
      await at(d, "/preview/foundations");
      const field = d.getByLabel("Example label");
      assert.ok(
        await d
          .locator(".work-rail")
          .evaluate(
            (rail) =>
              rail.querySelector(".brand-home").getBoundingClientRect().right <=
              rail.getBoundingClientRect().right,
          ),
      );
      await d.getByRole("button", { name: "Save example" }).click();
      assert.equal(await field.getAttribute("aria-invalid"), "true");
      assert.ok(await field.evaluate((el) => document.activeElement === el));
      await snapshot(
        d,
        "26-foundations-error",
        "local design preview",
        "Local gallery with an identified field error",
      );
      await field.fill("Morning clinic");
      await d.getByRole("button", { name: "Save example" }).click();
      await d.getByText("Example saved", { exact: true }).waitFor();
      await snapshot(
        d,
        "27-foundations-saved",
        "local design preview",
        "Local gallery after successful submission",
      );
      await d.getByRole("button", { name: "Reset", exact: true }).click();
      assert.equal(await field.inputValue(), "");
      await d.setViewportSize({ width: 390, height: 844 });
      const menu = d.getByRole("button", { name: "Open navigation" });
      await menu.click();
      const drawer = d.getByRole("dialog", {
        name: "MedBook Admin navigation",
      });
      await drawer.waitFor();
      await d.keyboard.press("Escape");
      await drawer.waitFor({ state: "hidden" });
      assert.ok(await menu.evaluate((el) => document.activeElement === el));
      await menu.click();
      await drawer.getByRole("link", { name: "Appointment states" }).click();
      await drawer.waitFor({ state: "hidden" });
      assert.equal(new URL(d.url()).hash, "#states");
      await demo.setOffline(true);
      await d.getByText("You’re offline", { exact: true }).waitFor();
      await demo.setOffline(false);
      await d
        .getByText("You’re offline", { exact: true })
        .waitFor({ state: "hidden" });
      await d.setViewportSize({ width: 1280, height: 900 });
      await d.addStyleTag({ content: "html {zoom:2}" });
      const zoom = await d.evaluate(() => ({
        content: document.documentElement.scrollWidth,
        viewport: innerWidth,
      }));
      assert.ok(zoom.content <= zoom.viewport);
      process.env.MEDBOOK_PRO_NAVIGATION = "0";
      try {
        await at(doctor, "/doctor/schedule");
        await doctor
          .locator(".staff-nav")
          .getByRole("link", { name: "My schedule" })
          .waitFor();
        assert.equal(await doctor.locator(".work-rail").count(), 0);
      } finally {
        delete process.env.MEDBOOK_PRO_NAVIGATION;
      }
      await at(doctor, "/doctor/schedule");
      await doctor
        .locator(".work-rail")
        .getByRole("link", { name: "My schedule" })
        .waitFor();
      record.flows.push({
        test: "Gallery validation, reset, mobile dialog keyboard focus, anchor activation, browser offline/online, 200% CSS zoom proxy and both staff shell configurations",
        result: "pass",
        zoom,
      });
    }
    const preview = await demo.request.get(origin + "/preview/start", {
      maxRedirects: 0,
    });
    assert.equal(preview.status(), 307);
    await at(d, "/workspace?view=doctor");
    await snapshot(
      d,
      "19-demo-switch",
      "loopback demo",
      "Demo workspace switcher",
    );
    await d.getByRole("button", { name: "Open doctor preview" }).click();
    await d.waitForURL((u) => u.pathname === "/doctor/schedule");
    for (const [route, name] of [
      ["/doctor/earnings", "20-demo-earnings"],
      ["/doctor/settings", "21-demo-settings"],
    ]) {
      await at(d, route);
      assert.equal(new URL(d.url()).pathname, route);
      await snapshot(
        d,
        name,
        "loopback demo doctor",
        "Illustrative secondary surface",
      );
      if (captureSet === "after" && route === "/doctor/settings") {
        const toggle = d.getByRole("switch").first();
        const initial = await toggle.getAttribute("aria-checked");
        await toggle.focus();
        await d.keyboard.press("Space");
        assert.notEqual(await toggle.getAttribute("aria-checked"), initial);
        await d.keyboard.press("Space");
        assert.equal(await toggle.getAttribute("aria-checked"), initial);
        record.flows.push({test: "Settings switch announces its state and toggles from the keyboard", result: "pass"});
      }
    }
    await at(d, "/workspace?view=admin");
    await d.getByRole("button", { name: "Open admin preview" }).click();
    await d.waitForURL((u) => u.pathname === "/admin/appointments");
    for (const [route, name] of [
      ["/admin/doctors", "22-demo-roster"],
      ["/admin/analytics", "23-demo-analytics"],
    ]) {
      await at(d, route);
      assert.equal(new URL(d.url()).pathname, route);
      await snapshot(
        d,
        name,
        "loopback demo admin",
        "Illustrative secondary surface",
      );
    }
    record.finished = new Date().toISOString();
    save();
    console.log(captureSet + " capture complete");
  } catch (e) {
    record.warnings.push({ stage, reason: safeError(e) });
    save();
    throw e;
  } finally {
    if (browser) await browser.close();
    if (server) await new Promise((r) => server.close(r));
    if (app) await app.close();
    await closePool();
    await pg.stop();
    const target = fs.realpathSync(tmp),
      tempRoot = fs.realpathSync(os.tmpdir());
    if (
      path.dirname(target) !== tempRoot ||
      !/^medbook-prd-audit-[a-zA-Z0-9]{6}$/.test(path.basename(target))
    )
      throw new Error("Unexpected audit fixture directory");
    fs.rmSync(target, {
      recursive: true,
      force: true,
      maxRetries: 3,
      retryDelay: 100,
    });
  }
}
main().catch((e) => {
  console.error(stage + ": " + safeError(e));
  process.exitCode = 1;
});
