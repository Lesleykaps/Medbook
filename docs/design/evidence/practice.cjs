// Package 3A. Read-only browser rehearsal against the isolated fictional review.
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const { gzipSync } = require("node:zlib");
const { chromium, firefox, webkit, devices } = require(
  process.env.MEDBOOK_AUDIT_PLAYWRIGHT ||
    path.resolve(".medbook/browser-tools/node_modules/playwright-core"),
);
const origin = "http://localhost:3476";
const output = path.join(__dirname, "practice");
const widths = [320, 390, 768, 1440, 1920];
const tags = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const checks = [];
const screens = {};
const title = { day: "Day", week: "Week", month: "Month", agenda: "Agenda" };
const fixtureFile = ".medbook/design-review/practice-accounts.json";

const json = (name, data) =>
  fs.writeFile(
    path.join(output, name + ".json"),
    JSON.stringify(data, null, 2) + "\n",
  );
const dayAt = (instant) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Harare",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(instant));
const calendar = (sample, view) =>
  "/practice/calendar?" +
  new URLSearchParams({ branch: sample.branch, date: dayAt(sample.at), view });
async function go(page, route) {
  return page.goto(origin + route, { waitUntil: "networkidle" });
}
async function isolated(browser, options = {}) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    timezoneId: "Africa/Harare",
    locale: "en-GB",
    reducedMotion: "reduce",
    serviceWorkers: "block",
    ...options,
  });
  await context.route("**/*", (route) =>
    new URL(route.request().url()).origin === origin
      ? route.continue()
      : route.abort(),
  );
  return context.newPage();
}
async function signIn(page, fixtures, name) {
  const account = fixtures.accounts.find((row) => row.name === name);
  assert.ok(account, "Expected the named fictional account.");
  const entry = name === "Tawanda Moyo" ? "/access" : "/access?next=%2Fpractice%2Fcalendar";
  await go(page, entry);
  await page.getByLabel("Email address").fill(account.email);
  await page.getByLabel("Password", { exact: true }).fill(fixtures.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click({ noWaitAfter: true });
  await page.waitForURL((url) => url.pathname !== "/access", { waitUntil:"domcontentloaded", timeout:60000 });
}
async function visual(page, name, options = {}) {
  for (const width of widths) {
    await page.setViewportSize({ width, height: width >= 1440 ? 900 : 844 });
    await page.evaluate(() => document.fonts.ready);
    if (width === 390 || width === 1440) {
      const png = path.join(output, name + "-" + width + ".png");
      if (options.crop) {
        await page.screenshot({
          path: path.join(output, options.fullView + "-" + width + ".png"),
          fullPage: true,
          animations: "disabled",
        });
        await page
          .locator(options.crop)
          .screenshot({ path: png, animations: "disabled" });
      } else
        await page.screenshot({
          path: png,
          fullPage: true,
          animations: "disabled",
        });
    }
    if (!(await page.evaluate(() => !!window.axe)))
      await page.addScriptTag({ path: require.resolve("axe-core/axe.min.js") });
    const result = await page.evaluate(
      async ({ tags }) => {
        const checks = await axe.run(document, {
          runOnly: { type: "tag", values: tags },
        });
        const interactive = [
          ...document.querySelectorAll(
            "main a[href], main button, main select, main input:not([type=hidden]), main summary, main textarea",
          ),
        ];
        const small = interactive
          .filter(
            (el) =>
              !el.disabled &&
              el.getBoundingClientRect().width &&
              el.getBoundingClientRect().height,
          )
          .filter((el) =>
            [el, ...(el.labels || [])].every((target) => {
              const r = target.getBoundingClientRect();
              return Math.round(r.height) < 44 || Math.round(r.width) < 44;
            }),
          )
          .map(
            (el) =>
              el.getAttribute("aria-label") ||
              el.name ||
              el.textContent.trim().slice(0, 60),
          );
        return {
          overflow: document.documentElement.scrollWidth - innerWidth,
          chronological: [...document.querySelectorAll(".practice-cell, .practice-day")].every((day) => {
            const times = [...day.querySelectorAll("time[datetime]")].map((el) => Date.parse(el.dateTime));
            return times.every((time, index) => index === 0 || time >= times[index - 1]);
          }),
          violations: checks.violations.map((item) => ({
            id: item.id,
            nodes: item.nodes.map((n) => n.target),
          })),
          small,
          grid: [
            ...document.querySelectorAll(".practice-week,.practice-month"),
          ].some((el) => el.getBoundingClientRect().width > 0),
          mobileAgenda: !!document
            .querySelector(".practice-mobile-agenda")
            ?.getBoundingClientRect().width,
        };
      },
      { tags },
    );
    screens[name + "-" + width] = result;
    console.log(
      "Scanned",
      name,
      width,
      "violations",
      result.violations.length,
      "overflow",
      result.overflow,
      "small",
      result.small.length,
    );
  }
}
async function roleCalendar(page, sample, view) {
  await go(page, calendar(sample, view));
  await page
    .getByRole("heading", { name: "Practice calendar", level: 1 })
    .waitFor();
  await page
    .getByRole("link", { name: title[view], exact: true })
    .filter({ visible: true })
    .waitFor();
  await page
    .getByRole("link", { name: new RegExp(sample.reference) })
    .filter({ visible: true })
    .first()
    .waitFor();
}
async function ownerScreens(browser, fixtures, ridge) {
  const p = await isolated(browser);
  try {
    await signIn(p, fixtures, "Tariro Manyika");
    for (const view of ["week", "month", "day", "agenda"]) {
      await roleCalendar(p, ridge, view);
      assert.ok(
        (await p.locator(".practice-heading").innerText()).includes(
          "Ridgeway Consulting Rooms",
        ),
      );
      await visual(p, "calendar-" + view);
      const visible = p
        .getByRole("link", { name: new RegExp(ridge.reference) })
        .filter({ visible: true })
        .first();
      assert.ok(
        (await visible.getAttribute("href")).includes(
          "/admin/appointments?ref=" + ridge.reference,
        ),
      );
    }
    checks.push(
      "The same Ridgeway appointment linked to the clinic receipt on the day, week, month and agenda views. Week and month use an agenda on phones.",
    );
    await go(p, "/practice/staff");
    await p.getByRole("heading", { name: "Staff and access" }).waitFor();
    await visual(p, "staff");
    await go(p, "/practice/settings?branch=ridgeway");
    await p.getByRole("heading", { name: "Practice settings" }).waitFor();
    await p
      .getByText("Edit branch and booking policies", { exact: true })
      .click();
    await visual(p, "settings");
    const editor = p
      .locator("summary")
      .filter({ hasText: /^Edit Branch consultation for / })
      .first();
    if (await editor.count()) {
      await editor.click();
      const service = editor.locator("..");
      for (const width of [390, 1440]) {
        await p.setViewportSize({ width, height: 900 });
        await service.screenshot({
          path: path.join(output, "service-editor-" + width + ".png"),
          animations: "disabled",
        });
      }
    }
    await go(p, calendar(ridge, "week"));
    await p.setViewportSize({ width: 1440, height: 900 });
    const nav = p.getByRole("navigation", { name: "Calendar view" });
    await nav.getByRole("link", { name: "Week", exact: true }).focus();
    await p.keyboard.press("Tab");
    assert.equal(
      await p.evaluate(() => document.activeElement.textContent),
      "Month",
    );
    await p.keyboard.press("Enter");
    await p.waitForURL((url) => url.searchParams.get("view") === "month");
    await nav.getByRole("link", { name: "Day", exact: true }).focus();
    await p.keyboard.press("Enter");
    await p.waitForURL((url) => url.searchParams.get("view") === "day");
    const visit = p
      .getByRole("link", { name: new RegExp(ridge.reference) })
      .filter({ visible: true })
      .first();
    await visit.focus();
    await p.keyboard.press("Enter");
    await p.waitForURL(
      (url) =>
        url.pathname === "/admin/appointments" &&
        url.searchParams.get("ref") === ridge.reference,
    );
    assert.ok(
      (await p.locator("#appointment-details").innerText()).includes(
        ridge.reference,
      ),
    );
    checks.push(
      "Tab and Enter switched calendar views and opened the selected appointment in the existing clinic register.",
    );
    await go(p, "/practice/settings?branch=ridgeway");
    const summary = p.getByText("Edit branch and booking policies", {
      exact: true,
    });
    await summary.focus();
    await p.keyboard.press("Enter");
    assert.equal(await summary.locator("..").getAttribute("open"), "");
    await p.keyboard.press("Tab");
    assert.equal(await p.evaluate(() => document.activeElement.name), "name");
    checks.push(
      "The branch policy disclosure opened with Enter and Tab moved focus to its first field.",
    );
  } finally {
    await p.context().close();
  }
}
async function doctorAndReception(browser, fixtures, ridge, milton) {
  const doctor = await isolated(browser);
  try {
    await signIn(doctor, fixtures, "Dr. Nyasha Gondo");
    await roleCalendar(doctor, ridge, "day");
    const visit = doctor.getByRole("link", {
      name: new RegExp(ridge.reference),
    });
    await visit.click();
    await doctor.waitForURL(
      (u) =>
        u.pathname === "/doctor/schedule" &&
        u.searchParams.get("ref") === ridge.reference,
    );
    assert.ok(
      (await doctor.locator("#appointment-details").innerText()).includes(
        ridge.reference,
      ),
    );
    await go(doctor, "/doctor/availability");
    const branch = doctor.getByLabel("Doctor", { exact: true });
    const choice = await branch
      .locator("option")
      .evaluateAll(
        (opts) => opts.find((o) => o.textContent.includes("Ridgeway"))?.value,
      );
    assert.ok(choice);
    await branch.selectOption(choice);
    await doctor.getByRole("button", { name: "View calendar" }).click();
    await doctor.waitForURL((u) => u.searchParams.get("doctor") === choice);
    await doctor
      .getByRole("heading", { name: "Special opening hours" })
      .waitFor();
    assert.ok(
      (await doctor.locator(".staff-pagehead").innerText()).includes(
        "Ridgeway",
      ),
    );
    await visual(doctor, "doctor-special-hours", {
      fullView: "doctor-availability",
      crop: ".practice-page:has(h2:text-is('Special opening hours'))",
    });
    checks.push(
      "The practitioner opened the linked doctor receipt, switched to their Ridgeway service and could review its special hours and bookable times.",
    );
  } finally {
    await doctor.context().close();
  }
  const clerk = await isolated(browser);
  try {
    await signIn(clerk, fixtures, "Tino Banda");
    await roleCalendar(clerk, ridge, "day");
    await visual(clerk, "reception-calendar");
    const visit = clerk.getByRole("link", {
      name: new RegExp(ridge.reference),
    });
    await visit.click();
    await clerk.waitForURL(
      (u) => u.pathname === "/reception/visits/" + ridge.reference,
    );
    assert.ok(
      (await clerk.locator("main").innerText()).includes(ridge.reference),
    );
    await go(clerk, calendar(milton, "day"));
    await clerk
      .getByText("This branch is outside your practice access.", {
        exact: true,
      })
      .waitFor();
    assert.equal(
      await clerk.locator("main a[href*='" + milton.reference + "']").count(),
      0,
    );
    await clerk.setViewportSize({ width: 390, height: 844 });
    await clerk.screenshot({
      path: path.join(output, "reception-branch-access-390.png"),
      fullPage: true,
      animations: "disabled",
    });
    await go(clerk, "/practice/staff");
    assert.equal(new URL(clerk.url()).pathname, "/reception");
    checks.push(
      "Ridgeway reception opened its own appointment. A Milton Park diary request showed the access notice and a staff-management request returned to reception.",
    );
  } finally {
    await clerk.context().close();
  }
  const guest = await isolated(browser);
  try {
    await go(guest, "/practice/staff");
    assert.equal(new URL(guest.url()).pathname, "/access");
  } finally {
    await guest.context().close();
  }
  const patient = await isolated(browser);
  try {
    await signIn(patient, fixtures, "Tawanda Moyo");
    await go(patient, calendar(ridge, "day"));
    assert.ok(!new URL(patient.url()).pathname.startsWith("/practice"));
  } finally {
    await patient.context().close();
  }
  checks.push(
    "Signed-out staff routes required sign-in, and the fictional patient's account was returned to its own workspace.",
  );
}
async function crossBrowsers(fixtures, ridge) {
  for (const [name, engine, options] of [
    ["Firefox", firefox, {}],
    ["iPhone WebKit", webkit, devices["iPhone 13"]],
  ]) {
    const browser = await engine.launch();
    try {
      const p = await isolated(browser, options);
      await signIn(p, fixtures, "Tino Banda");
      await roleCalendar(p, ridge, "week");
      await p
        .getByRole("link", { name: new RegExp(ridge.reference) })
        .filter({ visible: true })
        .first()
        .click();
      await p.waitForURL(
        (u) => u.pathname === "/reception/visits/" + ridge.reference,
      );
      assert.ok(
        (await p.locator("main").innerText()).includes(ridge.reference),
      );
      checks.push(
        name +
          " opened the signed-in calendar and its scoped reception receipt.",
      );
    } finally {
      await browser.close();
    }
  }
}
async function performanceRun(browser, fixtures, ridge) {
  const samples = [];
  for (const route of [
    calendar(ridge, "week"),
    "/practice/staff",
    "/practice/settings?branch=ridgeway",
  ]) {
    for (let run = 1; run <= 3; run++) {
      const p = await isolated(browser);
      try {
        await signIn(p, fixtures, "Tariro Manyika");
        await p.waitForLoadState("networkidle");
        await p.goto("about:blank");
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
          window.practiceLab = { lcp: null, cls: 0 };
          new PerformanceObserver((list) => {
            for (const e of list.getEntries())
              window.practiceLab.lcp = e.startTime;
          }).observe({ type: "largest-contentful-paint", buffered: true });
          new PerformanceObserver((list) => {
            for (const e of list.getEntries())
              if (!e.hadRecentInput) window.practiceLab.cls += e.value;
          }).observe({ type: "layout-shift", buffered: true });
        });
        const sizes = [];
        p.on("response", (r) => {
          if (new URL(r.url()).pathname.endsWith(".js"))
            sizes.push(r.body().then((bytes) => gzipSync(bytes).length));
        });
        await go(p, route);
        const lab = await p.evaluate(() => window.practiceLab);
        assert.ok(lab.lcp > 0);
        samples.push({
          route: route.split("?")[0],
          run,
          ...lab,
          gzipJs: (await Promise.all(sizes)).reduce((a, b) => a + b, 0),
        });
        console.log("Measured", route.split("?")[0], run);
      } finally {
        await p.context().close();
      }
    }
  }
  await json("performance", samples);
}
async function main() {
  const fixtures = JSON.parse(await fs.readFile(fixtureFile, "utf8"));
  const ridge = fixtures.samples.find((row) => row.branch === "ridgeway"),
    milton = fixtures.samples.find((row) => row.branch === "pilot-clinic");
  assert.ok(ridge && milton);
  await fs.mkdir(output, { recursive: true });
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    if (process.argv.includes("--performance")) {
      await performanceRun(browser, fixtures, ridge);
      return;
    }
    try {
      if (process.argv.includes("--roles")) {
        const prior = JSON.parse(await fs.readFile(path.join(output, "verification.json"), "utf8"));
        assert.equal(prior.sample.reference, ridge.reference);
        assert.ok(prior.checks.length >= 3 && prior.screens["settings-1440"]);
        checks.push(...prior.checks.slice(0,3));
        Object.assign(screens,prior.screens);
      } else await ownerScreens(browser, fixtures, ridge);
      await doctorAndReception(browser, fixtures, ridge, milton);
      await crossBrowsers(fixtures, ridge);
    } finally {
      await json("verification", {
        sample: ridge,
        date: dayAt(ridge.at),
        checks,
        screens,
      });
    }
    for (const [id, result] of Object.entries(screens)) {
      assert.equal(result.overflow, 0, id + " horizontal overflow");
      assert.equal(result.chronological, true, id + " calendar order");
      assert.deepEqual(result.violations, [], id + " accessibility");
      assert.deepEqual(result.small, [], id + " target size");
      if (id.startsWith("calendar-week-") || id.startsWith("calendar-month-")) {
        const mobile = Number(id.split("-").at(-1)) < 760;
        assert.equal(result.mobileAgenda, mobile, id + " agenda");
        assert.equal(result.grid, !mobile, id + " grid");
      }
    }
  } finally {
    await browser.close();
  }
}
main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
