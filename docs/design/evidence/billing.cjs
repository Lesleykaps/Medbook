// Local visual rehearsal for practice billing. Run with --before on the pre-billing build.
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const { gzipSync } = require("node:zlib");
const { chromium, firefox, webkit, devices } = require(
  process.env.MEDBOOK_AUDIT_PLAYWRIGHT || path.resolve(".medbook/browser-tools/node_modules/playwright-core"),
);

const origin = "http://localhost:3476";
const output = path.join(__dirname, "billing");
const review = path.resolve(".medbook/design-review");
const widths = [320, 390, 768, 1440, 1920];
const screenshotWidths = [390, 1440];
const rules = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const writeJson = (name, data) => fs.writeFile(path.join(output, name + ".json"), JSON.stringify(data, null, 2) + "\n");

async function newPage(browser, options = {}) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    timezoneId: "Africa/Harare",
    locale: "en-GB",
    reducedMotion: "reduce",
    serviceWorkers: "block",
    ...options,
  });
  await context.route("**/*", (route) => (
    new URL(route.request().url()).origin === origin ? route.continue() : route.abort()
  ));
  return context.newPage();
}

async function open(page, route) {
  return page.goto(origin + route, { waitUntil: "networkidle", timeout: 60000 });
}

async function signIn(page, fixtures, name, next = "/practice/settings") {
  const account = fixtures.accounts.find((row) => row.name === name);
  assert.ok(account?.email?.endsWith("@example.test"), "Expected a fictional test account.");
  await open(page, "/access?next=" + encodeURIComponent(next));
  const email = page.getByLabel("Email address");
  const password = page.getByLabel("Password", { exact: true });
  await email.waitFor();
  await password.waitFor();
  await email.fill(account.email);
  await password.fill(fixtures.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click({ noWaitAfter: true });
  await page.waitForURL((url) => url.pathname !== "/access", { waitUntil: "domcontentloaded", timeout: 60000 });
}

async function size(page, width) {
  await page.setViewportSize({ width, height: width >= 1440 ? 900 : 844 });
  await page.evaluate(() => document.fonts.ready);
}

async function capture(page, name, width) {
  await size(page, width);
  await page.screenshot({
    path: path.join(output, name + "-" + width + ".png"),
    fullPage: true,
    animations: "disabled",
  });
}

async function before(browser, fixtures) {
  const page = await newPage(browser);
  try {
    await signIn(page, fixtures, "Tariro Manyika");
    await open(page, "/practice/settings?branch=ridgeway");
    await page.getByRole("heading", { name: "Practice settings", level: 1 }).waitFor();
    assert.equal(await page.locator("a[href^='/practice/billing']").count(), 0);
    for (const width of screenshotWidths) await capture(page, "before-settings", width);
    const missing = await open(page, "/practice/billing");
    assert.equal(missing.status(), 404, "Only the original missing billing route belongs in this baseline.");
    for (const width of screenshotWidths) await capture(page, "before-billing", width);
    await writeJson("before", {
      observedAt: new Date().toISOString(),
      settings: "/practice/settings?branch=ridgeway",
      linkedBillingEntries: 0,
      billing: "/practice/billing",
      billingHttpStatus: missing.status(),
      widths: screenshotWidths,
    });
    console.log("Captured the practice settings and missing billing route at 390 and 1440 pixels.");
  } finally {
    await page.context().close();
  }
}

async function inspectViewport(page, width) {
  if (!(await page.evaluate(() => Boolean(window.axe)))) {
    await page.addScriptTag({ path: require.resolve("axe-core/axe.min.js") });
  }
  return page.evaluate(async ({ tags, target }) => {
    const { violations } = await window.axe.run(document, { runOnly: { type: "tag", values: tags } });
    const controls = [...document.querySelectorAll("main a[href], main button, main select, main input:not([type=hidden]), main summary, main textarea")];
    const small = controls.filter((el) => {
      const rect = el.getBoundingClientRect();
      if (el.disabled || !rect.width || !rect.height || getComputedStyle(el).visibility !== "visible") return false;
      return [el, ...(el.labels || [])].every((surface) => {
        const bounds = surface.getBoundingClientRect();
        return Math.round(bounds.width) < target || Math.round(bounds.height) < target;
      });
    }).map((el) => el.getAttribute("aria-label") || el.name || el.textContent.trim().slice(0, 70));
    return {
      overflow: Math.max(0, document.documentElement.scrollWidth - innerWidth),
      violations: violations.map(({ id, nodes }) => ({ id, targets: nodes.map((n) => n.target) })),
      minimumControl: target,
      small,
    };
  }, { tags: rules, target: width < 1024 ? 44 : 36 });
}

async function scan(page, name, audit) {
  await page.getByRole("heading", { level: 1 }).first().waitFor();
  for (const width of widths) {
    if (screenshotWidths.includes(width)) await capture(page, name, width);
    else await size(page, width);
    const state = await inspectViewport(page, width);
    audit.screens[name + "-" + width] = state;
    console.log(name, width, "overflow", state.overflow, "axe", state.violations.length, "small controls", state.small.length);
  }
}

async function keyboardOpen(page, link) {
  const href = await link.getAttribute("href");
  assert.ok(href?.startsWith("/"), "Expected an internal billing link.");
  await link.focus();
  assert.ok(await link.evaluate((element) => element === document.activeElement));
  await page.keyboard.press("Enter");
  await page.waitForURL((url) => url.pathname === new URL(href, origin).pathname, { timeout: 60000 });
  await page.getByRole("heading", { level: 1 }).first().waitFor();
  return href;
}

async function measure(browser, fixtures, name, route, actor) {
  const page = await newPage(browser);
  try {
    await signIn(page, fixtures, actor, route);
    await page.waitForLoadState("networkidle");
    await page.goto("about:blank");
    const client = await page.context().newCDPSession(page);
    await client.send("Network.enable");
    await client.send("Network.clearBrowserCache");
    await client.send("Network.setCacheDisabled", { cacheDisabled: true });
    await client.send("Network.emulateNetworkConditions", {
      offline: false, latency: 150, downloadThroughput: 200000, uploadThroughput: 93750,
    });
    await client.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    await page.addInitScript(() => {
      window.billingMetrics = { lcp: 0, cls: 0 };
      new PerformanceObserver((entries) => {
        for (const entry of entries.getEntries()) window.billingMetrics.lcp = entry.startTime;
      }).observe({ type: "largest-contentful-paint", buffered: true });
      let windowScore = 0, windowStart = -Infinity, lastShift = -Infinity;
      new PerformanceObserver((entries) => {
        for (const entry of entries.getEntries()) {
          if (entry.hadRecentInput) continue;
          if (entry.startTime - lastShift >= 1000 || entry.startTime - windowStart >= 5000) {
            windowScore = 0;
            windowStart = entry.startTime;
          }
          windowScore += entry.value;
          lastShift = entry.startTime;
          window.billingMetrics.cls = Math.max(window.billingMetrics.cls, windowScore);
        }
      }).observe({ type: "layout-shift", buffered: true });
    });
    const scripts = [];
    page.on("response", (res) => {
      if (new URL(res.url()).pathname.endsWith(".js")) {
        scripts.push(res.body().then((bytes) => gzipSync(bytes).length));
      }
    });
    const result = await open(page, route);
    assert.equal(result.status(), 200);
    assert.equal(new URL(page.url()).pathname, new URL(route, origin).pathname);
    await page.evaluate(() => document.fonts.ready);
    const metrics = await page.evaluate(() => window.billingMetrics);
    assert.ok(metrics.lcp > 0);
    console.log("Measured", name, Math.round(metrics.lcp), "ms");
    return { screen: name, ...metrics, gzipJs: (await Promise.all(scripts)).reduce((sum, size) => sum + size, 0) };
  } finally {
    await page.context().close();
  }
}

const overview = "/practice/billing";
const finance = "/finance/subscriptions";
const heading = (page, name) => page.getByRole("heading", { name, level: 1, exact: true });
const invoiceUrl = (number) => overview + "/invoices/" + encodeURIComponent(number);
const sameLink = (page, href) => page.locator("main a[href]").filter({ visible: true })
  .and(page.locator('a[href="' + href + '"]')).first();
const detail = (page, term) => page.locator("main dl > div").filter({
  has: page.getByText(term, { exact: true }),
}).locator("dd").innerText();

async function ownerJourney(browser, fixtures, owner, cases, audit) {
  const page = await newPage(browser);
  try {
    await signIn(page, fixtures, owner, "/practice/settings?branch=ridgeway");
    await open(page, "/practice/settings?branch=ridgeway");
    await heading(page, "Practice settings").waitFor();
    await scan(page, "settings", audit);
    await size(page, 390);
    const entry = page.locator('a[href="/practice/billing"]').filter({ visible: true }).first();
    if (!(await entry.count())) {
      const menu = page.getByRole("button", { name: "Open navigation" });
      await menu.focus();
      await page.keyboard.press("Enter");
      await page.getByRole("dialog").waitFor();
    }
    await entry.waitFor();
    await keyboardOpen(page, entry);
    await heading(page, "Subscription and billing").waitFor();
    audit.checks.push("At phone width the owner reached billing from the existing practice workspace using the keyboard.");
    await scan(page, "billing-overview", audit);
    const paidLink = sameLink(page, cases.paid);
    await paidLink.waitFor();
    await keyboardOpen(page, paidLink);
    await heading(page, "Subscription invoice").waitFor();
    assert.ok((await page.locator("main").innerText()).includes(fixtures.paidInvoice));
    const paidTotal = await detail(page, "Invoice total");
    assert.match(paidTotal, /^USD [\d,]+\.\d{2}$/);
    assert.equal(await detail(page, "Balance due"), "USD 0.00");
    await scan(page, "paid-invoice", audit);
    await keyboardOpen(page, sameLink(page, cases.receipt));
    await heading(page, "Payment receipt").waitFor();
    const receiptText = await page.locator("main").innerText();
    assert.ok(receiptText.includes(fixtures.paidInvoice));
    assert.match(receiptText, /RCT-\d+/);
    assert.equal(await detail(page, "Amount received"), paidTotal);
    await scan(page, "payment-receipt", audit);
    await page.evaluate(() => {
      window.billingPrintCount = 0;
      window.print = () => { window.billingPrintCount++; };
    });
    await page.getByRole("button", { name: "Print receipt", exact: true }).click();
    assert.equal(await page.evaluate(() => window.billingPrintCount), 1);
    await page.emulateMedia({ media: "print" });
    try {
      await size(page, 850);
      assert.ok(await heading(page, "Payment receipt").isVisible());
      assert.ok(await page.locator(".billing-paper").getByText("MedBook Pro", { exact: true }).isVisible());
      assert.equal(await page.locator(".work-top:visible, .work-rail:visible, main .billing-actions:visible").count(), 0);
      await page.screenshot({ path: path.join(output, "payment-receipt-print.png"), fullPage: true, animations: "disabled" });
    } finally {
      await page.emulateMedia({ media: "screen" });
    }
    audit.checks.push("The owner opened a settled invoice and its receipt using the keyboard. The receipt matched the invoice number and total, and the settled invoice showed zero balance.");
    audit.checks.push("Print receipt invoked the browser print function. Print media retained the branded receipt and hid staff navigation and interactive actions.");

    await open(page, overview);
    await heading(page, "Subscription and billing").waitFor();
    await keyboardOpen(page, sameLink(page, cases.open));
    await heading(page, "Subscription invoice").waitFor();
    assert.ok((await page.locator("main").innerText()).includes(fixtures.openInvoice));
    const unpaidTotal = await detail(page, "Invoice total");
    assert.notEqual(unpaidTotal, "USD 0.00");
    assert.equal(await detail(page, "Balance due"), unpaidTotal);
    const refresh = page.getByRole("button", { name: "Refresh payment status", exact: true });
    await Promise.all([
      page.waitForNavigation({ waitUntil: "domcontentloaded" }),
      refresh.click(),
    ]);
    assert.equal(new URL(page.url()).pathname, cases.open);
    assert.equal(await detail(page, "Balance due"), unpaidTotal);
    audit.checks.push("Refreshing a pending invoice returned the same balance and payment status.");
    assert.equal(await page.locator('main a[href="' + cases.open + '/receipt"]').count(), 0);
    await scan(page, "open-invoice", audit);
    await open(page, cases.open + "/receipt");
    assert.equal(await heading(page, "Payment receipt").count(), 0);
    audit.checks.push("The open invoice had no receipt link, and opening its receipt URL directly did not produce a payment receipt.");
    await open(page, finance);
    assert.equal(await heading(page, "Payment reconciliation").count(), 0);
    audit.checks.push("The owner could view their billing records and could not open the financial reviewer workspace.");
  } finally {
    await page.context().close();
  }
}

async function permissions(browser, fixtures, practice, reviewer, cases, audit) {
  const page = await newPage(browser);
  try {
    await signIn(page, fixtures, reviewer, finance);
    await heading(page, "Payment reconciliation").waitFor();
    const pending = page.locator("form").filter({ has: page.getByRole("button", { name: "Verify payment", exact: true }) }).first();
    for (const [role, name] of [
      ["combobox", "Statement source"], ["textbox", "Statement reference"],
      ["textbox", "Statement amount"], ["combobox", "Statement currency"],
    ]) {
      const field = pending.getByRole(role, { name, exact: true });
      await field.waitFor();
      assert.equal(await field.inputValue(), "");
    }
    await scan(page, "payment-reconciliation", audit);
    assert.ok(!(await page.locator("main").innerText()).includes("Tawanda Moyo"));
    await open(page, cases.paid);
    assert.equal(await heading(page, "Subscription invoice").count(), 0);
    audit.checks.push("The reviewer saw a pending transfer and blank independent statement fields. Their sign-in did not grant access to the practice owner's invoice.");
    await open(page, finance);
    await page.getByRole("button", { name: "Sign out", exact: true }).click();
    await page.getByRole("button", { name: "Sign in", exact: true }).waitFor();
    await page.goBack({ waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: "Sign in", exact: true }).waitFor();
    assert.equal(await heading(page, "Payment reconciliation").count(), 0);
    audit.checks.push("After the finance reviewer signed out, browser Back required sign-in before reopening reconciliation.");
  } finally {
    await page.context().close();
  }
  for (const [name, landing] of [
    ["Tawanda Moyo", "/patient"],
    ["Tino Banda", "/reception"],
    ["Dr. Nyasha Gondo", "/doctor/schedule"],
    ["Lindiwe Zulu", "/practice/calendar"],
  ]) {
    const restricted = await newPage(browser);
    try {
      await signIn(restricted, practice, name, landing);
      for (const [route, title] of [
        [overview, "Subscription and billing"],
        [cases.paid, "Subscription invoice"],
        [cases.receipt, "Payment receipt"],
        [finance, "Payment reconciliation"],
      ]) {
        await open(restricted, route);
        assert.equal(await heading(restricted, title).count(), 0, name + " could read " + title);
        assert.ok(!(await restricted.locator("body").innerText()).includes(fixtures.paidInvoice));
      }
    } finally {
      await restricted.context().close();
    }
  }
  audit.checks.push("The patient, receptionist, practitioner and non-owner clinic manager could not read the subscription, invoice, receipt or reconciliation workspace.");
  const guest = await newPage(browser);
  try {
    for (const route of [overview, cases.paid, cases.receipt, finance]) {
      await open(guest, route);
      assert.equal(new URL(guest.url()).pathname, "/access");
      assert.ok(!(await guest.locator("body").innerText()).includes(fixtures.paidInvoice));
    }
    audit.checks.push("Signed-out requests to billing, invoice, receipt and reconciliation routes required sign-in.");
  } finally {
    await guest.context().close();
  }
}

async function crossBrowsers(fixtures, owner, cases, audit) {
  for (const [name, engine, options] of [
    ["Firefox", firefox, {}], ["iPhone WebKit", webkit, devices["iPhone 13"]],
  ]) {
    const browser = await engine.launch();
    try {
      const page = await newPage(browser, options);
      await signIn(page, fixtures, owner, overview);
      await heading(page, "Subscription and billing").waitFor();
      const history = page.getByRole("table", { name: "Practice subscription invoices", exact: true });
      await history.getByRole("link", { name: fixtures.paidInvoice, exact: true }).click();
      await heading(page, "Subscription invoice").waitFor();
      await sameLink(page, cases.receipt).click();
      await heading(page, "Payment receipt").waitFor();
      assert.ok((await page.locator("main").innerText()).includes(fixtures.paidInvoice));
      audit.checks.push(name + " exposed the labelled invoice table and opened its settled invoice and verified receipt.");
    } finally {
      await browser.close();
    }
  }
}

async function main() {
  const practice = JSON.parse(await fs.readFile(path.join(review, "practice-accounts.json"), "utf8"));
  await fs.mkdir(output, { recursive: true });
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    if (process.argv.includes("--before")) return await before(browser, practice);
    const fixtures = JSON.parse(await fs.readFile(path.join(review, "billing-accounts.json"), "utf8"));
    assert.ok(fixtures.openInvoice && fixtures.paidInvoice && fixtures.openInvoice !== fixtures.paidInvoice);
    const owner = fixtures.accounts.find((a) => a.role === "owner")?.name;
    const reviewer = fixtures.accounts.find((a) => a.role === "reviewer")?.name;
    assert.ok(owner && reviewer && owner !== reviewer);
    const cases = {
      open: invoiceUrl(fixtures.openInvoice), paid: invoiceUrl(fixtures.paidInvoice),
      receipt: invoiceUrl(fixtures.paidInvoice) + "/receipt",
    };
    if (process.argv.includes("--performance")) {
      const measurements = [];
      for (const [name, route, actor] of [
        ["Subscription and billing", overview, owner], ["Subscription invoice", cases.open, owner],
        ["Payment receipt", cases.receipt, owner], ["Payment reconciliation", finance, reviewer],
      ]) {
        for (let run = 1; run <= 3; run++) {
          measurements.push({ run, ...await measure(browser, fixtures, name, route, actor) });
        }
      }
      return await writeJson("performance", measurements);
    }
    const audit = { observedAt: new Date().toISOString(), screens: {}, checks: [] };
    try {
      await ownerJourney(browser, fixtures, owner, cases, audit);
      await permissions(browser, fixtures, practice, reviewer, cases, audit);
      await crossBrowsers(fixtures, owner, cases, audit);
    } finally {
      await writeJson("verification", audit);
    }
    for (const [screen, result] of Object.entries(audit.screens)) {
      assert.equal(result.overflow, 0, screen + " horizontal overflow");
      assert.deepEqual(result.violations, [], screen + " accessibility");
      assert.deepEqual(result.small, [], screen + " target sizes");
    }
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
