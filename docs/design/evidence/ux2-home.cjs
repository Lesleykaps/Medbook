// Start npm run review:discovery first. All accounts and appointments below are fictional.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { gzipSync } = require("node:zlib");
const { chromium, firefox, webkit, devices } = require(
  process.env.MEDBOOK_AUDIT_PLAYWRIGHT ||
    path.resolve(".medbook/browser-tools/node_modules/playwright-core"),
);
const output = process.argv.includes("--regression") ? path.resolve(".medbook/front-door/ux2-public-regression") : path.join(__dirname, "ux2-home");
const origin = "http://localhost:3476",
  phone = { width: 390, height: 844 };
const evidence = { screens: {}, flows: [], browsers: [], performance: [] };
const credentials = JSON.parse(
  fs.readFileSync(
    path.resolve(".medbook/design-review/fictional-accounts.json"),
    "utf8",
  ),
);
const fixture = credentials.clinics.find(
  (c) => c.slug === "borrowdale-dental-practice",
);
const other = credentials.clinics.find(
  (c) => c.slug === "acacia-family-clinic",
);
async function context(browser, options = {}) {
  const c = await browser.newContext({
    viewport: phone,
    locale: "en-GB",
    timezoneId: "Africa/Harare",
    reducedMotion: "reduce",
    ...options,
  });
  await c.route("**/*", (r) =>
    new URL(r.request().url()).origin === origin ? r.continue() : r.abort(),
  );
  return c;
}
async function go(p, route) {
  await p.goto(origin + route, { waitUntil: "networkidle" });
}
async function checkPage(p, name, widths = [320, 390, 768, 1440]) {
  const original = p.viewportSize();
  evidence.screens[name] = {};
  for (const width of widths) {
    await p.setViewportSize({ width, height: width === 1440 ? 900 : 844 });
    await p.evaluate(async () => {
      await document.fonts.ready;
      await new Promise((r) =>
        requestAnimationFrame(() => requestAnimationFrame(r)),
      );
    });
    const m = await p.evaluate(() => {
      const controls = [
        ...document.querySelectorAll(
          "a[href],input:not([type=hidden]),button,select,summary",
        ),
      ].filter(
        (x) =>
          x.getBoundingClientRect().width && x.getBoundingClientRect().height,
      );
      return {
        overflow: document.documentElement.scrollWidth - innerWidth,
        small: controls
          .filter((x) =>
            [x, ...Array.from(x.labels || [])].every((t) => {
              const b = t.getBoundingClientRect();
              return Math.round(b.width) < 44 || Math.round(b.height) < 44;
            }),
          )
          .map((x) =>
            (x.getAttribute("aria-label") || x.name || x.textContent)
              .trim()
              .slice(0, 50),
          ),
      };
    });
    if (width === 390 || width === 1440) {
      if (!(await p.evaluate(() => !!window.axe)))
        await p.addScriptTag({ path: require.resolve("axe-core/axe.min.js") });
      m.violations = await p.evaluate(async () =>
        (
          await axe.run(document, {
            runOnly: {
              type: "tag",
              values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"],
            },
          })
        ).violations.map((v) => ({
          id: v.id,
          elements: v.nodes.map((n) => n.target),
        })),
      );
      m.image = name + "-" + width + ".png";
      await p.screenshot({
        path: path.join(output, m.image),
        fullPage: true,
        animations: "disabled",
      });
    }
    if (width === 768 && name === "guest") {
      m.image = "guest-768.png";
      await p.screenshot({ path: path.join(output, m.image), fullPage: true });
    }
    evidence.screens[name][width] = m;
  }
  await p.setViewportSize(original);
  console.log("Checked " + name);
}
async function login(p, clinic, role) {
  const account = clinic.accounts.find((m) => m.role === role);
  await p.getByRole("textbox", { name: "Email address" }).fill(account.email);
  await p.getByLabel("Password", { exact: true }).fill(credentials.password);
  await p.getByRole("button", { name: "Sign in", exact: true }).click();
}
async function runFlows(browser) {
  const c = await context(browser, { hasTouch: true }),
    p = await c.newPage();
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  try {
    await go(p, "/");
    assert.equal(
      (await c.cookies()).filter((x) => x.name === "medbook_session").length,
      0,
    );
    await checkPage(p, "guest");
    await p
      .getByRole("link", { name: "All specialities", exact: true })
      .click();
    await p.waitForURL("**/specialties");
    await checkPage(p, "specialities");
    await p.getByRole("link", { name: "Dentistry", exact: true }).click();
    await p.waitForURL(
      (u) =>
        u.pathname === "/find-care" &&
        u.searchParams.get("speciality") === "dentistry",
    );
    await p
      .getByRole("heading", { name: "1 doctor found", exact: true })
      .waitFor();
    await checkPage(p, "guest-results");
    const card = p.locator(".dd-result");
    const fee = await card.locator(".dd-price").innerText();
    const first = await card.locator("time").getAttribute("datetime");
    await card
      .getByRole("link", { name: /Borrowdale Dental Practice/ })
      .click();
    await p.waitForURL((u) => u.pathname === "/clinics/" + fixture.slug);
    await checkPage(p, "clinic");
    await p.getByRole("link", { name: /Back to results/ }).click();
    await p.waitForURL(
      (u) =>
        u.pathname === "/find-care" &&
        u.searchParams.get("speciality") === "dentistry",
    );
    await p
      .locator(".dd-result")
      .getByRole("link", { name: /Borrowdale Dental Practice/ })
      .click();
    await p.getByRole("heading", { level: 1, name: fixture.clinic }).waitFor();
    await p.getByRole("link", { name: /View profile/ }).click();
    await p
      .getByRole("heading", { level: 1, name: "Dr. Farai Mutasa" })
      .waitFor();
    await checkPage(p, "guest-profile");
    assert.ok((await p.title()).includes("Dr. Farai Mutasa"));
    assert.match(
      await p.locator('meta[name="robots"]').last().getAttribute("content"),
      /noindex/,
    );
    await p.getByRole("link", { name: "Back to clinic", exact: true }).click();
    await p.getByRole("heading", { level: 1, name: fixture.clinic }).waitFor();
    await p.getByRole("link", { name: /Back to results/ }).click();
    await p.waitForURL(
      (u) =>
        u.pathname === "/find-care" &&
        u.searchParams.get("speciality") === "dentistry",
    );
    await p
      .locator(".dd-result")
      .getByRole("link", { name: /Borrowdale Dental Practice/ })
      .click();
    await p.getByRole("heading", { level: 1, name: fixture.clinic }).waitFor();
    await p.getByRole("link", { name: /View profile/ }).click();
    assert.equal(
      (await c.cookies()).filter((x) => x.name === "medbook_session").length,
      0,
    );
    const bookPath = await p
      .getByRole("link", { name: "Book appointment", exact: true })
      .getAttribute("href");
    await p
      .getByRole("link", { name: "Book appointment", exact: true })
      .click();
    await p.waitForURL(
      (u) =>
        u.pathname === "/access" && u.searchParams.get("next") === bookPath,
    );
    await login(p, fixture, "patient");
    await p.waitForURL((u) => u.pathname === "/doctors/dr-farai-mutasa/book");
    await p.getByRole("heading", { name: "Book an appointment" }).waitFor();
    await p.locator('input[name="time"]:enabled').first().check();
    await p
      .getByRole("button", { name: "Review appointment", exact: true })
      .click();
    assert.equal(await p.locator(".dd-total strong").innerText(), fee);
    await p
      .getByRole("button", { name: "Confirm appointment", exact: true })
      .click();
    await p.waitForURL(
      (u) => u.pathname === "/appointments" && u.searchParams.has("ref"),
    );
    const ref = new URL(p.url()).searchParams.get("ref");
    const appt = p
      .locator("article")
      .filter({ has: p.getByText("Ref. " + ref, { exact: true }) });
    assert.equal(
      await appt.locator("time").first().getAttribute("datetime"),
      first,
    );
    assert.ok((await appt.innerText()).includes(fee));
    await appt.getByText("Due at clinic", { exact: true }).waitFor();
    await appt.screenshot({
      path: path.join(output, "booking-patient-390.png"),
    });
    const clinicLocal = (options) =>
      new Intl.DateTimeFormat("en-GB", {
        timeZone: "Africa/Harare",
        ...options,
      }).format(new Date(first));
    const day = clinicLocal({
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
    const time = clinicLocal({
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
    for (const [role, url] of [
      ["doctor", "/doctor/schedule"],
      ["admin", "/admin/appointments"],
    ]) {
      const staff = await context(browser),
        page = await staff.newPage();
      try {
        await go(page, "/access");
        await login(page, fixture, role);
        await page.waitForURL((u) => u.pathname === url);
        await go(page, url + "?ref=" + ref);
        const detail = page.locator("#appointment-details");
        await detail.getByText(ref, { exact: true }).waitFor();
        await detail.getByText("Due at clinic", { exact: true }).waitFor();
        assert.ok((await detail.innerText()).includes(fee));
        await detail.getByText(day, { exact: true }).waitFor();
        assert.ok((await detail.innerText()).includes(time + " CAT"));
        await detail.getByText(fixture.clinic, { exact: true }).waitFor();
        await detail.screenshot({
          path: path.join(output, "booking-" + role + "-390.png"),
        });
      } finally {
        await staff.close();
      }
    }
    evidence.booking = {
      fictional: true,
      reference: ref,
      clinic: fixture.clinic,
      fee,
      startsAt: first,
      payment: "Due at clinic",
      verifiedIn: ["My appointments", "Doctor schedule", "Admin appointments"],
    };
    const guest = await context(browser),
      otherPage = await guest.newPage();
    try {
      await go(otherPage, "/find-care?speciality=dentistry");
      assert.notEqual(
        await otherPage.locator(".dd-result time").getAttribute("datetime"),
        first,
      );
      await go(otherPage, bookPath);
      await login(otherPage, other, "patient");
      await otherPage
        .getByRole("heading", {
          name: "This visit needs a " + fixture.clinic + " account",
        })
        .waitFor();
      await checkPage(otherPage, "different-clinic", [390]);
      assert.equal(await otherPage.locator('input[name="time"]').count(), 0);
    } finally {
      await guest.close();
    }
    await go(p, "/");
    await checkPage(p, "patient", [320, 390, 1440]);
    await p.getByRole("link", { name: /View clinic Borrowdale/ }).click();
    await p.waitForURL((u) => u.pathname === "/clinics/workspace/pilot-clinic");
    await p.getByRole("heading", { level: 1, name: fixture.clinic }).waitFor();
    await p.getByRole("link", { name: /View profile/ }).click();
    await p.waitForURL((u) => u.pathname === "/doctors/dr-farai-mutasa");
    await p.getByRole("link", { name: "Back to clinic", exact: true }).click();
    await p.getByRole("heading", { level: 1, name: fixture.clinic }).waitFor();
    const visitors = await context(browser),
      site = await visitors.newPage();
    try {
      await go(site, "/");
      await site
        .getByRole("combobox", { name: "Location" })
        .selectOption("Bulawayo");
      await site
        .getByRole("button", { name: "Find a doctor", exact: true })
        .click();
      await site
        .getByRole("heading", { name: "1 doctor found", exact: true })
        .waitFor();
      await site.getByRole("heading", { name: "Dr. Simba Dube" }).waitFor();
      await go(site, "/clinics");
      await checkPage(site, "clinics");
      await site
        .getByRole("combobox", { name: "City" })
        .selectOption("Bulawayo");
      await site.getByRole("button", { name: "Apply" }).click();
      await site
        .getByRole("heading", { name: "1 clinic", exact: true })
        .waitFor();
      await site
        .getByRole("heading", { name: "Eye Centre", exact: true })
        .waitFor();
    } finally {
      await visitors.close();
    }
    assert.deepEqual(errors, []);
    evidence.flows.push(
      "Signed-out speciality and city discovery",
      "Clinic, doctor and filtered return links",
      "Exact public booking destination survives clinic sign-in",
      "One pay-at-clinic reference, amount and time across three independent accounts",
      "Taken time disappears from public results",
      "Wrong clinic membership cannot open checkout",
      "Private patient clinic links stay in their own workspace",
    );
    for (const [name, results] of Object.entries(evidence.screens))
      for (const [w, m] of Object.entries(results)) {
        assert.equal(m.overflow, 0, name + " " + w + " overflow");
        if (Number(w) <= 768)
          assert.deepEqual(m.small, [], name + " " + w + " touch");
        assert.deepEqual(m.violations || [], [], name + " " + w + " axe");
      }
  } finally {
    await c.close();
  }
}
async function alternate() {
  for (const [name, engine, device] of [
    ["iPhone 13 WebKit", webkit, devices["iPhone 13"]],
    ["Firefox", firefox, { viewport: phone }],
  ]) {
    const b = await engine.launch();
    try {
      const c = await context(b, device),
        p = await c.newPage();
      await go(p, "/");
      await p.getByRole("link", { name: "Dentistry", exact: true }).click();
      await p
        .locator(".dd-result")
        .getByRole("link", { name: /Borrowdale Dental Practice/ })
        .click();
      await p
        .getByRole("heading", { level: 1, name: fixture.clinic })
        .waitFor();
      await p.getByRole("link", { name: /View profile/ }).click();
      await p
        .getByRole("link", { name: "Book appointment", exact: true })
        .click();
      await p.getByRole("heading", { name: "Sign in to MedBook" }).waitFor();
      evidence.browsers.push({
        name,
        version: b.version(),
        result: "Homepage through booking sign-in passed",
      });
    } finally {
      await b.close();
    }
  }
}
async function performanceTest(b) {
  for (let i = 0; i < 3; i++)
    for (const route of [
      "/",
      "/find-care?speciality=dentistry",
      "/clinics/borrowdale-dental-practice",
    ]) {
      const c = await b.newContext({
        viewport: phone,
        isMobile: true,
        hasTouch: true,
      });
      try {
        const p = await c.newPage(),
          cdp = await c.newCDPSession(p);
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
        const sizes = [];
        p.on("response", (r) => {
          if (new URL(r.url()).pathname.endsWith(".js"))
            sizes.push(r.body().then((b) => gzipSync(b).length));
        });
        await go(p, route);
        await p.evaluate(() => document.fonts.ready);
        evidence.performance.push({
          route,
          ...(await p.evaluate(() => window.lab)),
          gzipJs: (await Promise.all(sizes)).reduce((a, b) => a + b, 0),
        });
      } finally {
        await c.close();
      }
    }
}
(async () => {
  fs.mkdirSync(output, { recursive: true });
  const b = await chromium.launch({ headless: true, channel: "chrome" });
  const perf = process.argv.includes("--performance");
  try {
    if (perf) await performanceTest(b);
    else {
      await runFlows(b);
      await alternate();
    }
  } finally {
    await b.close();
    fs.writeFileSync(
      path.join(output, perf ? "performance.json" : "verification.json"),
      JSON.stringify(perf ? evidence.performance : evidence, null, 2) + "\n",
    );
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
