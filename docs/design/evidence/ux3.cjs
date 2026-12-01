// Run after npm run review:discovery. Every credential and visit here is fictional.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium, firefox, webkit, devices } = require(
  process.env.MEDBOOK_AUDIT_PLAYWRIGHT ||
    path.resolve(".medbook/browser-tools/node_modules/playwright-core"),
);
const area = process.argv.includes("--regression") ? path.resolve(".medbook/front-door/ux3-regression") : path.join(__dirname, "ux3");
const origin = "http://localhost:3476";
const baseline = process.argv.includes("--before");
const captures = {},
  checks = [];
let sample = {};
const { createHash } = require("node:crypto");
const { gzipSync } = require("node:zlib");
const accounts = JSON.parse(
  fs.readFileSync(
    path.resolve(".medbook/design-review/fictional-accounts.json"),
    "utf8",
  ),
);
const clinic = accounts.clinics.find(
  (c) => c.slug === "borrowdale-dental-practice",
);
async function pageFor(
  browser,
  device = { viewport: { width: 390, height: 844 } },
) {
  const context = await browser.newContext({
    ...device,
    locale: "en-GB",
    timezoneId: "Africa/Harare",
    reducedMotion: "reduce",
  });
  await context.route("**/*", (r) =>
    new URL(r.request().url()).origin === origin ? r.continue() : r.abort(),
  );
  return context.newPage();
}
async function visit(p, url) {
  await p.goto(origin + url, { waitUntil: "networkidle" });
}
async function signIn(p, role = "patient", group = clinic) {
  await p
    .getByRole("textbox", { name: "Email address" })
    .fill(group.accounts.find((a) => a.role === role).email);
  await p.getByLabel("Password", { exact: true }).fill(accounts.password);
  await p.getByRole("button", { name: "Sign in", exact: true }).click();
  await p.waitForURL((url) => url.pathname !== "/access");
}
async function capture(p, name, widths = [390, 1440]) {
  const original = p.viewportSize();
  console.log("Checking " + name);
  for (const width of widths) {
    await p.setViewportSize({ width, height: width === 1440 ? 900 : 844 });
    await p.evaluate(() => document.fonts.ready);
    await p.evaluate(
      () =>
        new Promise((r) =>
          requestAnimationFrame(() => requestAnimationFrame(r)),
        ),
    );
    const id = (baseline ? "before-" : "") + name + "-" + width;
    if (width === 390 || width === 1440)
      await p.screenshot({
        path: path.join(area, id + ".png"),
        fullPage: true,
        animations: "disabled",
      });
    if (!baseline) {
      if (!(await p.evaluate(() => !!window.axe)))
        await p.addScriptTag({ path: require.resolve("axe-core/axe.min.js") });
      const metrics = await p.evaluate(async () => {
        const issues = (
          await axe.run(document, {
            runOnly: {
              type: "tag",
              values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"],
            },
          })
        ).violations.map((v) => ({
          id: v.id,
          nodes: v.nodes.map((n) => n.target),
        }));
        const small = [
          ...document.querySelectorAll(
            "a[href],input:not([type=hidden]),textarea,select,summary,button",
          ),
        ]
          .filter(
            (el) =>
              el.getBoundingClientRect().width &&
              el.getBoundingClientRect().height &&
              !el.classList.contains("skip-link"),
          )
          .filter((el) =>
            [el, ...(el.labels || [])].every((x) => {
              const r = x.getBoundingClientRect();
              return Math.round(r.height) < 44 || Math.round(r.width) < 44;
            }),
          )
          .map(
            (el) =>
              el.getAttribute("aria-label") ||
              el.name ||
              el.textContent.trim().slice(0, 45),
          );
        return {
          overflow: document.documentElement.scrollWidth - innerWidth,
          issues,
          small,
        };
      });
      captures[id] = metrics;
    }
  }
  await p.setViewportSize(original);
}
async function before(b) {
  const p = await pageFor(b);
  await visit(p, "/access");
  await capture(p, "sign-in");
  await signIn(p);
  await visit(p, "/");
  await capture(p, "overview");
  await visit(p, "/appointments");
  await capture(p, "appointments");
  await visit(p, "/doctors/dr-farai-mutasa/book");
  await capture(p, "booking");
}
async function portalSignIn(p) {
  const a = JSON.parse(
    fs.readFileSync(
      path.resolve(".medbook/design-review/portal-patient.json"),
      "utf8",
    ),
  );
  await p.getByRole("textbox", { name: "Email address" }).fill(a.email);
  await p.getByLabel("Password", { exact: true }).fill(a.password);
  await p.getByRole("button", { name: "Sign in", exact: true }).click();
  await p.waitForURL((u) => u.pathname !== "/access");
}
async function staffView(b, role, ref, time, state, pay, captureDetail = true) {
  const route = role === "doctor" ? "/doctor/schedule" : "/admin/appointments";
  const p = await pageFor(b);
  try {
    await visit(p, "/access");
    await signIn(p, role);
    await visit(p, route + "?ref=" + ref);
    const details = p.locator("#appointment-details");
    await details.getByText(ref, { exact: true }).waitFor();
    await details.getByText(pay, { exact: true }).waitFor();
    await details.getByText(state, { exact: true }).waitFor();
    assert.ok((await details.innerText()).includes(time + " CAT"));
    assert.ok((await details.innerText()).includes("US$40"));
    if (state === "Confirmed" && captureDetail)
      await details.screenshot({
        path: path.join(area, "moved-" + role + "-390.png"),
      });
  } finally {
    await p.context().close();
  }
}
async function after(b) {
  const p = await pageFor(b);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  try {
    await visit(p, "/access/activate");
    await capture(p, "activate", [390]);
    await visit(p, "/account/verify");
    await capture(p, "verify", [390]);
    await visit(p, "/access/reset");
    await capture(p, "reset", [390]);
    await visit(p, "/access");
    await capture(p, "sign-in");
    await portalSignIn(p);
    assert.equal(new URL(p.url()).pathname, "/patient");
    await visit(p, "/account");
    await capture(p, "account", [320, 390, 768, 1440]);
    await p.getByLabel("Phone number (optional)").fill("abc");
    await p.getByRole("button", { name: "Save preferences" }).click();
    await p.getByText("Check your phone number.").waitFor();
    await p.getByLabel("Phone number (optional)").fill("0771234567");
    await p
      .getByLabel("Preferred language for clinic contact")
      .selectOption("Shona");
    await p.getByRole("checkbox", { name: /Preselect email/ }).check();
    await p.getByRole("button", { name: "Save preferences" }).click();
    await p.getByText("Preferences saved.").waitFor();
    await visit(p, "/account");
    assert.equal(
      await p.getByLabel("Phone number (optional)").inputValue(),
      "+263771234567",
    );
    await visit(p, "/doctors/dr-farai-mutasa/book");
    await capture(p, "booking");
    assert.equal(
      await p
        .getByRole("checkbox", { name: /Email my confirmation/ })
        .isChecked(),
      true,
    );
    await p.locator('input[name="time"]:enabled').first().check();
    await p.getByRole("button", { name: "Review appointment" }).click();
    await p.getByRole("heading", { name: "Review your appointment" }).waitFor();
    await capture(p, "review", [390]);
    await p
      .getByRole("button", { name: "Confirm appointment", exact: true })
      .click();
    await p.waitForURL(
      (u) => u.pathname === "/appointments" && u.searchParams.has("ref"),
    );
    const ref = new URL(p.url()).searchParams.get("ref"),
      base = "/appointments/" + ref;
    sample = { reference: ref, fee: "US$40" };
    let record = p
      .locator("article")
      .filter({ has: p.getByText("Ref. " + ref, { exact: true }) });
    await record.getByText("Due at clinic", { exact: true }).waitFor();
    const initial = await record.locator("time").getAttribute("datetime");
    sample.initial = initial;
    await capture(p, "appointments", [390, 1440]);
    await visit(p, "/patient");
    await capture(p, "overview", [320, 390, 768, 1440]);
    await visit(p, base);
    await capture(p, "details", [320, 390, 768, 1440]);
    const ics = await p.request.get(origin + base + "/calendar");
    assert.equal(ics.status(), 200);
    assert.match(ics.headers()["cache-control"], /no-store/);
    const cal = await ics.text();
    assert.match(cal, /SUMMARY:Appointment\r?\n/);
    assert.ok(
      !cal.includes(ref) &&
        !cal.includes(clinic.clinic) &&
        !cal.includes("Ruva") &&
        !cal.includes("Mutasa") &&
        !cal.includes("US$"),
    );
    await p.getByRole("link", { name: "Reschedule", exact: true }).click();
    await p.getByRole("heading", { name: "Reschedule appointment" }).waitFor();
    await capture(p, "reschedule", [320, 390, 768, 1440]);
    await p.locator('input[name="newTime"]').last().check();
    await p.getByRole("button", { name: "Review new time" }).click();
    await p.getByRole("heading", { name: "Review your new time" }).waitFor();
    await capture(p, "review-move", [390]);
    await p.getByRole("button", { name: "Confirm new time" }).click();
    await p.waitForURL((u) => u.pathname === base);
    record = p.locator("article");
    const moved = await record.locator("time").getAttribute("datetime");
    assert.notEqual(moved, initial);
    sample.moved = moved;
    await record.getByText("Due at clinic", { exact: true }).waitFor();
    await p
      .getByText("Appointment rescheduled", { exact: true })
      .last()
      .waitFor();
    const localTime = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Africa/Harare",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(moved));
    for (const role of ["doctor", "admin"])
      await staffView(b, role, ref, localTime, "Confirmed", "Due at clinic");
    const updated = await (
      await p.request.get(origin + base + "/calendar")
    ).text();
    assert.equal(
      cal.match(/UID:[^\r\n]+/)[0],
      updated.match(/UID:[^\r\n]+/)[0],
    );
    assert.match(updated, /SEQUENCE:2/);
    const other = await pageFor(b);
    try {
      const gate = await other.request.get(origin + base + "/calendar");
      assert.equal(gate.status(), 401);
      await visit(other, base);
      await other.waitForURL(
        (u) => u.pathname === "/access" && u.searchParams.get("next") === base,
      );
      await signIn(other, "patient");
      await other
        .getByRole("heading", {
          name: /not found|page.*found|couldn.t find|unavailable/i,
        })
        .first()
        .waitFor();
      assert.equal(await other.locator("article.pf-record").count(), 0);
      const result = await other.request.get(origin + base + "/calendar");
      assert.equal(result.status(), 404);
    } finally {
      await other.context().close();
    }
    await record.getByRole("button", { name: "Cancel appointment" }).click();
    await capture(p, "confirm-cancel", [390]);
    await p.getByRole("button", { name: "Keep visit" }).click();
    await record.getByRole("button", { name: "Cancel appointment" }).click();
    await p
      .getByRole("alertdialog")
      .getByRole("button", { name: /cancel/i })
      .click();
    await record.getByText("Cancelled", { exact: true }).waitFor();
    await record.getByText("Voided", { exact: true }).waitFor();
    for (const role of ["doctor", "admin"])
      await staffView(b, role, ref, localTime, "Cancelled", "Voided");
    await visit(p, "/account/privacy");
    await p.getByLabel("Request type").selectOption("export");
    await p.getByRole("button", { name: "Submit request" }).click();
    await p.getByText("Your request is on file.", { exact: false }).waitFor();
    await capture(p, "privacy", [390]);
    const admin = await pageFor(b);
    try {
      await visit(admin, "/access");
      await signIn(admin, "admin");
      await visit(admin, "/admin/data-requests");
      const requests = admin
        .locator(".portal-queue li")
        .filter({ hasText: "Ruva Dube" })
        .filter({ hasText: "Export a copy" });
      const received = requests.getByRole("button", { name: "Start review" });
      if (!(await received.count())) {
        // Finish only this fictional patient's previous rehearsal before repeating the transition.
        await requests.getByRole("button", { name: "Mark handled with patient" }).click();
        await visit(p, "/account/privacy");
        await p.getByLabel("Request type").selectOption("export");
        await p.getByRole("button", { name: "Submit request" }).click();
        await p.getByText("Your request is on file.", { exact: false }).waitFor();
        await visit(admin, "/admin/data-requests");
      }
      await received.click();
      await requests.getByText("Under review", { exact: true }).waitFor();
      await capture(admin, "clinic-privacy", [390]);
    } finally {
      await admin.context().close();
    }
    await visit(p, "/account/privacy");
    await p.getByText("Under review", { exact: true }).first().waitFor();
    checks.push(
      "A signed-in patient saved a validated +263 contact and email preference, then booked using that preference.",
      "A patient moved and cancelled the same appointment. Independent doctor and clinic accounts agreed on the time, fee, reference and payment at each step.",
      "Signed-out and other-patient calendar and detail reads were denied. The private calendar used a stable UID and updated sequence.",
      "A patient data request reached the clinic review queue, and its changed status returned to the patient.",
    );
    assert.deepEqual(errors, []);
    await recovery(b);
    for (const [name, driver, device] of [
      ["WebKit iPhone 13", webkit, devices["iPhone 13"]],
      ["Firefox", firefox, { viewport: { width: 390, height: 844 } }],
    ]) {
      const engine = await driver.launch();
      try {
        const t = await pageFor(engine, device);
        await visit(t, "/patient");
        await portalSignIn(t);
        await t.getByRole("heading", { name: "Your care overview" }).waitFor();
        await visit(t, base);
        await t.getByRole("heading", { name: "Appointment details" }).waitFor();
        await t
          .locator("article")
          .getByText("Cancelled", { exact: true })
          .waitFor();
        checks.push(
          name +
            " " +
            engine.version() +
            " opened a protected deep link and read the saved appointment.",
        );
      } finally {
        await engine.close();
      }
    }
    await prepareOpenReview(b);
    for (const [id, m] of Object.entries(captures)) {
      assert.equal(m.overflow, 0, id + " horizontal overflow");
      assert.deepEqual(m.issues, [], id + " axe");
      if (!id.endsWith("1440"))
        assert.deepEqual(m.small, [], id + " touch targets");
    }
  } finally {
    fs.writeFileSync(
      path.join(area, "verification.json"),
      JSON.stringify({ fictional: true, checks, sample, captures }, null, 2) +
        "\n",
    );
    await p.context().close();
  }
}
async function prepareOpenReview(b) {
  const p = await pageFor(b);
  try {
    await visit(p, "/patient");
    await portalSignIn(p);
    await p.getByRole("heading", { name: "Your care overview" }).waitFor();
    const next = p.locator(".portal-next-action");
    if (await next.count()) await next.click();
    else {
      await visit(p, "/doctors/dr-farai-mutasa/book");
      await p.locator('input[name="time"]:enabled').first().check();
      await p.getByRole("button", { name: "Review appointment" }).click();
      await p
        .getByRole("button", { name: "Confirm appointment", exact: true })
        .click();
      await p.waitForURL(
        (u) => u.pathname === "/appointments" && u.searchParams.has("ref"),
      );
      await visit(
        p,
        "/appointments/" + new URL(p.url()).searchParams.get("ref"),
      );
    }
    await p.getByRole("heading", { name: "Appointment details" }).waitFor();
    const ref = new URL(p.url()).pathname.split("/").pop();
    const startsAt = await p.locator("article time").getAttribute("datetime");
    sample.openForReview = { reference: ref, startsAt };
    const local = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Africa/Harare",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(startsAt));
    for (const role of ["doctor", "admin"])
      await staffView(b, role, ref, local, "Confirmed", "Due at clinic", false);
    checks.push(
      "A separate confirmed fictional appointment is available for local reviewer changes and was checked in both dashboards.",
    );
  } finally {
    await p.context().close();
  }
}
async function recovery(b) {
  const a = JSON.parse(
    fs.readFileSync(
      path.resolve(".medbook/design-review/portal-patient.json"),
      "utf8",
    ),
  );
  const p = await pageFor(b);
  try {
    await visit(p, "/access/recover");
    await capture(p, "recover", [390]);
    await p.getByRole("textbox", { name: "Account email" }).fill(a.email);
    const file = path.resolve(
      ".medbook/design-review/account-mail/reset-" +
        createHash("sha256").update(a.email).digest("hex").slice(0, 20) +
        ".json",
    );
    const previous = fs.existsSync(file) ? fs.statSync(file).mtimeMs : 0;
    await p.getByRole("button", { name: "Send recovery link" }).click();
    await p.getByText("Check your email", { exact: true }).waitFor();
    await p.waitForFunction(() => document.readyState === "complete");
    const end = Date.now() + 8000;
    while (
      (!fs.existsSync(file) || fs.statSync(file).mtimeMs <= previous) &&
      Date.now() < end
    )
      await new Promise((r) => setTimeout(r, 100));
    assert.ok(
      fs.existsSync(file) && fs.statSync(file).mtimeMs > previous,
      "Expected a fresh private recovery preview. Allow the recovery rate window to elapse between repeated runs.",
    );
    const link = JSON.parse(fs.readFileSync(file, "utf8")).link;
    assert.equal(new URL(link).origin, origin);
    await p.goto(link);
    await p.waitForFunction(() => !location.hash);
    await p.getByLabel("New password").fill(a.password);
    await p.getByRole("button", { name: "Reset password" }).click();
    await p.getByText("Your password was updated.", { exact: false }).waitFor();
    await portalSignIn(p);
    await p.getByRole("heading", { name: "Your care overview" }).waitFor();
    checks.push(
      "The dedicated fictional patient reset their password using the private local mail preview, then signed in. The original local rehearsal credentials are usable.",
    );
  } finally {
    await p.context().close();
  }
}
async function performance(b) {
  const results = [];
  for (const route of ["/patient", "/appointments", "/account"]) {
    for (let i = 0; i < 3; i++) {
      const p = await pageFor(b);
      try {
        await visit(p, "/access");
        await portalSignIn(p);
        const cdp = await p.context().newCDPSession(p);
        await cdp.send("Network.enable");
        await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
        await cdp.send("Network.emulateNetworkConditions", {
          offline: false,
          latency: 150,
          downloadThroughput: 200000,
          uploadThroughput: 93750,
        });
        await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
        await p.addInitScript(() => {
          window.lab = { lcp: null, cls: 0 };
          new PerformanceObserver((l) => {
            for (const e of l.getEntries()) window.lab.lcp = e.startTime;
          }).observe({ type: "largest-contentful-paint", buffered: true });
          new PerformanceObserver((l) => {
            for (const e of l.getEntries())
              if (!e.hadRecentInput) window.lab.cls += e.value;
          }).observe({ type: "layout-shift", buffered: true });
        });
        const scripts = [];
        p.on("response", (r) => {
          if (new URL(r.url()).pathname.endsWith(".js"))
            scripts.push(r.body().then((x) => gzipSync(x).length));
        });
        await visit(p, route);
        results.push({
          route,
          ...(await p.evaluate(() => window.lab)),
          gzipJs: (await Promise.all(scripts)).reduce((a, b) => a + b, 0),
        });
      } finally {
        await p.context().close();
      }
    }
  }
  fs.writeFileSync(
    path.join(area, "performance.json"),
    JSON.stringify(results, null, 2) + "\n",
  );
}
async function main() {
  fs.mkdirSync(area, { recursive: true });
  const b = await chromium.launch({ channel: "chrome" });
  try {
    if (baseline) await before(b);
    else if (process.argv.includes("--performance")) await performance(b);
    else await after(b);
  } finally {
    await b.close();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
