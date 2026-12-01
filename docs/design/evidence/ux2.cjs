// Run against npm run review:discovery. Each browser session creates a fresh fictional clinic.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { gzipSync } = require("node:zlib");
const { chromium, firefox, webkit, devices } = require(
  process.env.MEDBOOK_AUDIT_PLAYWRIGHT ||
    path.resolve(".medbook/browser-tools/node_modules/playwright-core"),
);
const baseline = process.argv.includes("--baseline-performance");
const measuring = baseline || process.argv.includes("--performance");
const origin = baseline ? "http://localhost:3477" : "http://localhost:3476";
const output = process.argv.includes("--regression")
  ? path.resolve(".medbook/front-door/ux2-regression")
  : path.join(__dirname, "ux2");
const phone = { width: 390, height: 844 };
const evidence = {
  synthetic: true,
  engine: "",
  screens: {},
  checks: [],
  performance: [],
};
fs.mkdirSync(output, { recursive: true });

async function snapshot(page, name, widths = [320, 390, 768, 1440]) {
  const original = page.viewportSize();
  evidence.screens[name] = {};
  for (const width of widths) {
    await page.setViewportSize({ width, height: width === 1440 ? 900 : 844 });
    await page.evaluate(async () => {
      await document.fonts.ready;
      await new Promise((r) =>
        requestAnimationFrame(() => requestAnimationFrame(r)),
      );
    });
    const metrics = await page.evaluate(() => {
      const dialog = document.querySelector("dialog[open]");
      const root = dialog || document;
      const nodes = [
        ...root.querySelectorAll(
          "a[href],button,input:not([type=hidden]),select,textarea",
        ),
      ].filter(
        (el) =>
          !el.classList.contains("skip-link") &&
          el.getBoundingClientRect().width &&
          el.getBoundingClientRect().height,
      );
      const small = nodes
        .filter((el) =>
          [el, ...Array.from(el.labels || [])].every((target) => {
            const r = target.getBoundingClientRect();
            return Math.round(r.width) < 44 || Math.round(r.height) < 44;
          }),
        )
        .map((el) =>
          (el.getAttribute("aria-label") || el.name || el.textContent)
            .trim()
            .slice(0, 50),
        );
      return {
        overflow: document.documentElement.scrollWidth - innerWidth,
        small,
      };
    });
    assert.equal(metrics.overflow, 0, name + " overflows at " + width);
    if ([390, 1440].includes(width)) {
      if (!(await page.evaluate(() => Boolean(window.axe))))
        await page.addScriptTag({
          path: require.resolve("axe-core/axe.min.js"),
        });
      metrics.violations = await page.evaluate(async () => {
        const result = await axe.run(document, {
          runOnly: {
            type: "tag",
            values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"],
          },
        });
        return result.violations.map((v) => ({
          id: v.id,
          elements: v.nodes.map((n) => n.target),
        }));
      });
    }
    if (
      width === 390 ||
      (width === 1440 && ["search", "profile", "review"].includes(name)) ||
      (width === 768 && name === "search")
    ) {
      metrics.image = name + "-" + width + ".png";
      await page.screenshot({
        path: path.join(output, metrics.image),
        fullPage: ["choose", "review"].includes(name),
        animations: "disabled",
      });
    }
    evidence.screens[name][width] = metrics;
  }
  await page.setViewportSize(original);
  console.log("Checked " + name);
}
async function go(page, route) {
  await page.goto(origin + route, { waitUntil: "networkidle" });
}
async function ready(page, title) {
  await page.getByRole("heading", { name: title, exact: true }).waitFor();
}
async function mobilePerformance(browser, state, route) {
  const ctx = await browser.newContext({
    viewport: phone,
    storageState: state,
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 1,
  });
  try {
    const p = await ctx.newPage();
    const c = await ctx.newCDPSession(p);
    await c.send("Network.enable");
    await c.send("Network.setCacheDisabled", { cacheDisabled: true });
    await c.send("Network.emulateNetworkConditions", {
      offline: false,
      latency: 150,
      downloadThroughput: 200000,
      uploadThroughput: 93750,
    });
    await c.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    await p.addInitScript(() => {
      window.vitals = { lcpMs: null, cls: 0 };
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) window.vitals.lcpMs = e.startTime;
      }).observe({ type: "largest-contentful-paint", buffered: true });
      new PerformanceObserver((list) => {
        for (const e of list.getEntries())
          if (!e.hadRecentInput) window.vitals.cls += e.value;
      }).observe({ type: "layout-shift", buffered: true });
    });
    const sizes = [];
    p.on("response", (res) => {
      if (new URL(res.url()).pathname.endsWith(".js"))
        sizes.push(res.body().then((b) => gzipSync(b).length));
    });
    await go(p, route);
    assert.equal(new URL(p.url()).pathname, route);
    await p.locator("h1").waitFor();
    const metrics = await p.evaluate(() => window.vitals);
    return {
      route,
      ...metrics,
      gzipJs: (await Promise.all(sizes)).reduce((a, b) => a + b, 0),
    };
  } finally {
    await ctx.close();
  }
}

async function otherBrowsers() {
  const checks = [];
  for (const [name, engine, launch, device] of [
    ["WebKit (iPhone 13 viewport and touch)", webkit, {}, devices["iPhone 13"]],
    ["Firefox", firefox, {}, { viewport: phone }],
    [
      "Edge",
      chromium,
      { channel: "msedge" },
      { viewport: phone, hasTouch: true },
    ],
  ]) {
    const browser = await engine.launch({ headless: true, ...launch });
    try {
      const ctx = await browser.newContext({
        ...device,
        locale: "en-GB",
        timezoneId: "Africa/Harare",
      });
      const p = await ctx.newPage();
      await go(p, "/doctors");
      await p.getByRole("button", { name: "Filters", exact: true }).click();
      const drawer = p.getByRole("dialog");
      await drawer
        .getByRole("combobox", { name: "Speciality", exact: true })
        .selectOption("dentistry");
      await drawer.getByRole("button", { name: "Apply filters" }).click();
      await ready(p, "1 doctor found");
      await p.getByRole("link", { name: /View profile/ }).click();
      await p
        .getByRole("link", { name: "Book appointment", exact: true })
        .click();
      await p.locator('input[name="time"]:enabled').first().check();
      await p.getByRole("button", { name: "Review appointment" }).click();
      await ready(p, "Review your appointment");
      await p.getByRole("button", { name: "Confirm appointment" }).click();
      await p.waitForURL(
        (u) => u.pathname === "/appointments" && u.searchParams.has("ref"),
      );
      await p
        .getByText("Appointment confirmed", { exact: true })
        .first()
        .waitFor();
      checks.push({
        browser: name,
        version: browser.version(),
        result:
          "Filter, profile, mobile review and confirmed pay-at-clinic visit passed.",
      });
      console.log(name + " passed");
    } finally {
      await browser.close();
    }
  }
  fs.writeFileSync(
    path.join(output, "browsers.json"),
    JSON.stringify(checks, null, 2) + "\n",
  );
}

async function main() {
  if (process.argv.includes("--browsers")) return otherBrowsers();
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  evidence.engine = browser.version();
  try {
    const ctx = await browser.newContext({
      viewport: phone,
      locale: "en-GB",
      timezoneId: "Africa/Harare",
      reducedMotion: "reduce",
      hasTouch: true,
    });
    await ctx.route("**/*", (route) =>
      new URL(route.request().url()).origin === origin
        ? route.continue()
        : route.abort(),
    );
    const p = await ctx.newPage();
    const errors = [];
    p.on("pageerror", (e) => errors.push(String(e.message)));
    await go(p, "/doctors");
    await ready(p, "8 doctors found");
    const state = await ctx.storageState();
    // The performance session has its own synthetic clinic; switching review roles cannot affect it.
    if (measuring) {
      for (let i = 0; i < 3; i++) {
        const routes = ["/doctors", "/doctors/dr-farai-mutasa"];
        if (!baseline) routes.push("/doctors/dr-farai-mutasa/book");
        for (const route of routes)
          evidence.performance.push(
            await mobilePerformance(browser, state, route),
          );
      }
      fs.writeFileSync(
        path.join(output, baseline ? "before-performance.json" : "performance.json"),
        JSON.stringify(evidence.performance, null, 2) + "\n",
      );
      return;
    }
    await snapshot(p, "search");
    await p.evaluate(() => window.scrollTo(0, 650));
    const searchPosition = await p.getByRole("searchbox").boundingBox();
    assert.ok(searchPosition.y >= 0 && searchPosition.y < 50, "Phone search stays in reach while comparing results");
    await p.evaluate(() => window.scrollTo(0, 0));
    const cards = p.locator(".dd-result");
    assert.equal(await cards.count(), 6);
    const firstDates = await cards
      .locator("time")
      .evaluateAll((nodes) => nodes.map((n) => n.dateTime));
    assert.deepEqual(firstDates, [...firstDates].sort());
    await p.getByRole("combobox", { name: "Sort by" }).selectOption("fee");
    await p.waitForURL((u) => u.searchParams.get("sort") === "fee");
    const fees = await cards.locator(".dd-price").allTextContents();
    await p.getByRole("link", { name: "Next", exact: true }).click();
    await p.waitForURL((u) => u.searchParams.get("page") === "2");
    fees.push(...(await cards.locator(".dd-price").allTextContents()));
    const numeric = fees.map((f) => Number(f.replace("US$", "")));
    assert.deepEqual(
      numeric,
      [...numeric].sort((a, b) => a - b),
    );
    const last = cards.last();
    const lastId = await last.getAttribute("id");
    await last.getByRole("link", { name: /View profile/ }).click();
    await p.getByRole("link", { name: "Back to results" }).click();
    await p.waitForURL(
      (u) =>
        u.searchParams.get("page") === "2" &&
        u.searchParams.get("sort") === "fee" &&
        u.hash === "#" + lastId,
    );
    assert.ok(
      await p
        .locator("#" + lastId)
        .evaluate(
          (el) =>
            el.getBoundingClientRect().top < innerHeight &&
            el.getBoundingClientRect().bottom > 0,
        ),
    );
    evidence.checks.push(
      "Both pages sort by fee; Back to results restores the doctor, page and sort.",
    );
    await go(p, "/doctors");
    const filters = p.getByRole("button", { name: "Filters", exact: true });
    await filters.click();
    const sheet = p.getByRole("dialog", { name: "Filter doctors" });
    await sheet
      .getByRole("combobox", { name: "City", exact: true })
      .selectOption("Harare");
    await snapshot(p, "filters", [320, 390]);
    await p.keyboard.press("Escape");
    assert.ok(await filters.evaluate((el) => el === document.activeElement));
    await filters.click();
    assert.equal(
      await sheet
        .getByRole("combobox", { name: "City", exact: true })
        .inputValue(),
      "",
    );
    await sheet
      .getByRole("combobox", { name: "City", exact: true })
      .selectOption("Harare");
    await sheet
      .getByRole("combobox", { name: "Speciality", exact: true })
      .selectOption("dentistry");
    await sheet.getByRole("button", { name: "Apply filters" }).click();
    await ready(p, "1 doctor found");
    await p.getByRole("button", { name: "Filters (2)" }).waitFor();
    await p.getByRole("button", { name: "Filters (2)" }).click();
    await sheet.getByRole("button", { name: "Reset filters" }).click();
    await ready(p, "8 doctors found");
    await p.getByRole("searchbox").fill("no-such-doctor");
    await p.getByRole("button", { name: "Search", exact: true }).click();
    await ready(p, "No matching doctors");
    await snapshot(p, "empty", [320, 390]);
    await p.getByRole("link", { name: "Show all doctors" }).click();
    await ready(p, "8 doctors found");
    evidence.checks.push(
      "Mobile filters cancel and restore keyboard focus, Apply and Reset change live results, empty search recovers.",
    );
    const dentist = p.locator("#result-dr-farai-mutasa");
    const fee = await dentist.locator(".dd-price").innerText();
    const first = await dentist.locator("time").getAttribute("datetime");
    const dateLabel = await dentist.locator("time").innerText();
    await dentist.getByRole("link", { name: /View profile/ }).click();
    await ready(p, "Dr. Farai Mutasa");
    assert.equal(
      await p.locator(".dd-book-facts time").getAttribute("datetime"),
      first,
    );
    assert.equal(await p.locator(".dd-mobile-book strong").innerText(), fee);
    await snapshot(p, "profile");
    const book = p.getByRole("link", { name: "Book appointment", exact: true });
    const box = await book.boundingBox();
    assert.ok(box.y >= 0 && box.y + box.height <= phone.height);
    await book.click();
    await ready(p, "Book an appointment");
    await snapshot(p, "choose");
    const time = p.locator('input[name="time"]:enabled').first();
    const slot = await time.inputValue();
    await time.check();
    await p
      .getByRole("checkbox", { name: "Email my confirmation and reminder" })
      .check();
    await p
      .getByRole("textbox", { name: "Email address" })
      .fill("patient@example.test");
    await p.getByRole("button", { name: "Review appointment" }).click();
    await ready(p, "Review your appointment");
    assert.ok(
      await p
        .getByRole("heading", { level: 1 })
        .evaluate((el) => el === document.activeElement),
    );
    assert.ok(
      (await p.locator(".dd-receipt").innerText()).includes(
        dateLabel.split(" · ")[1],
      ),
    );
    assert.equal(await p.locator(".dd-total strong").innerText(), fee);
    await p.getByRole("button", { name: "Edit appointment details" }).click();
    assert.equal(
      await p.locator('input[name="time"]:checked').inputValue(),
      slot,
    );
    assert.equal(
      await p.getByRole("textbox", { name: "Email address" }).inputValue(),
      "patient@example.test",
    );
    await p.getByRole("button", { name: "Review appointment" }).click();
    await ready(p, "Review your appointment");
    await snapshot(p, "review");
    const stale = await ctx.newPage();
    await go(stale, "/doctors/dr-farai-mutasa/book");
    await stale.locator('input[name="time"][value="' + slot + '"]').check();
    await stale.getByRole("button", { name: "Review appointment" }).click();
    await ready(stale, "Review your appointment");
    await p
      .getByRole("button", { name: "Confirm appointment", exact: true })
      .click();
    await p.waitForURL(
      (u) => u.pathname === "/appointments" && u.searchParams.has("ref"),
    );
    const ref = new URL(p.url()).searchParams.get("ref");
    const record = p
      .locator("article")
      .filter({ has: p.getByText("Ref. " + ref, { exact: true }) });
    assert.equal(
      await record.locator("time").first().getAttribute("datetime"),
      first,
    );
    assert.ok((await record.innerText()).includes(fee));
    await snapshot(p, "confirmation", [390]);
    await stale
      .getByRole("button", { name: "Confirm appointment", exact: true })
      .click();
    await stale
      .getByRole("alert")
      .filter({ hasText: /booked|unavailable/ })
      .first()
      .waitFor();
    await stale
      .locator('input[name="time"]:checked')
      .waitFor({ state: "hidden" });
    assert.equal(await stale.locator('input[name="time"]:checked').count(), 0);
    await stale.close();
    const updated = await ctx.newPage();
    await go(updated, "/doctors/dr-farai-mutasa");
    assert.notEqual(
      await updated.locator(".dd-book-facts time").getAttribute("datetime"),
      first,
    );
    await go(updated, "/doctors?q=dental");
    assert.notEqual(
      await updated.locator(".dd-result time").getAttribute("datetime"),
      first,
    );
    await updated.close();
    evidence.checks.push(
      "Card, profile, receipt and persisted visit agree on fee and time; Edit preserves contact and slot; a stale review cannot double-book.",
    );
    for (const [label, route] of [
      ["Doctor schedule", "/doctor/schedule"],
      ["Admin appointments", "/admin/appointments"],
    ]) {
      await record.getByRole("button", { name: label, exact: true }).click();
      await p.waitForURL(
        (u) => u.pathname === route && u.searchParams.get("ref") === ref,
      );
      const details = p.locator("#appointment-details");
      await details.getByText(ref, { exact: true }).waitFor();
      await details.getByText("Due at clinic", { exact: true }).waitFor();
      assert.ok((await details.innerText()).includes(fee));
      if (label === "Doctor schedule") {
        await go(p, "/doctor/availability");
        const remove = p.getByRole("button", { name: /^Remove .* period / });
        while (await remove.count()) await remove.first().click();
        await p.getByRole("button", { name: "Save availability" }).click();
        await p.getByText(/Availability saved/).waitFor();
      }
      await go(
        p,
        "/workspace?view=patient&next=" +
          encodeURIComponent("/appointments?ref=" + ref),
      );
      await p.getByRole("button", { name: "Open patient preview" }).click();
      await p.waitForURL(
        (u) =>
          u.pathname === "/appointments" && u.searchParams.get("ref") === ref,
      );
    }
    evidence.checks.push(
      "The same reference and amount are due at clinic in My appointments, the doctor schedule and admin appointments.",
    );
    await go(p, "/doctors?q=dental");
    await p.getByText("No available times", { exact: true }).waitFor();
    await p.getByRole("link", { name: /View profile/ }).click();
    await p.getByText("No available times", { exact: true }).waitFor();
    assert.equal(
      await p
        .getByRole("link", { name: "Book appointment", exact: true })
        .count(),
      0,
    );
    await snapshot(p, "no-times", [320, 390]);
    await go(p, "/doctors/dr-farai-mutasa/book");
    await p
      .getByText("This doctor has no available appointment times.")
      .waitFor();
    assert.equal(
      await p.getByRole("button", { name: "Confirm appointment" }).count(),
      0,
    );
    evidence.checks.push(
      "Closing weekly hours removes availability from list, profile and direct booking while the existing appointment remains visible.",
    );
    assert.deepEqual(errors, []);
    for (const [name, scans] of Object.entries(evidence.screens))
      for (const [width, m] of Object.entries(scans)) {
        assert.deepEqual(
          m.violations ?? [],
          [],
          name + " accessibility " + width,
        );
        if (Number(width) <= 768)
          assert.deepEqual(m.small, [], name + " target size " + width);
      }
  } finally {
    if (!measuring)
      fs.writeFileSync(
        path.join(output, "verification.json"),
        JSON.stringify(evidence, null, 2) + "\n",
      );
    await browser.close();
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
