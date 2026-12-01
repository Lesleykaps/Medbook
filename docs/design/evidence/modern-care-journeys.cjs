const fs = require("node:fs/promises");
const path = require("node:path");
const assert = require("node:assert/strict");
const { chromium } = require(
  process.env.MEDBOOK_AUDIT_PLAYWRIGHT ||
    path.resolve(".medbook/browser-tools/node_modules/playwright-core"),
);
const out = path.resolve("docs/design/modern-care");
const origin = "http://127.0.0.1:3486";
const review = path.resolve(
  process.env.MEDBOOK_MODERN_FIXTURES ||
    ".medbook/modern-preview/.medbook/design-review",
);
const report = { states: [], roles: [], mobile: [] };
async function shot(page, name) {
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({
    path: path.join(out, name + ".jpg"),
    type: "jpeg",
    quality: 74,
    fullPage: true,
  });
}
async function run(browser) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
  });
  const page = await context.newPage();
  const empty = "http://127.0.0.1:3487";
  for (const route of ["/", "/find-care", "/clinics", "/for-providers"]) {
    await page.goto(empty + route);
    if (route === "/find-care")
      await page.getByText("No doctors listed yet").waitFor();
    if (route === "/" || route === "/clinics")
      await page
        .getByText("Public clinic listings are being prepared")
        .waitFor();
    assert(
      !/Fictional clinic listings|Acacia Family Clinic/.test(
        await page.locator("main").innerText(),
      ),
    );
    await shot(page, "empty-" + (route.slice(1) || "home"));
    report.states.push("empty " + route);
  }
  await context.setOffline(true);
  await page.getByText("You’re offline").waitFor();
  await shot(page, "offline");
  await context.setOffline(false);
  await page.goto("http://127.0.0.1:3488/find-care");
  await page.getByRole("button", { name: "Try again" }).waitFor();
  await shot(page, "directory-error");
  report.states.push("offline", "directory failure and retry control");
  await page.goto(origin + "/find-care");
  const profile = await page
    .locator(".dd-result a.dd-profile-link")
    .first()
    .getAttribute("href");
  await page.goto(origin + profile);
  await shot(page, "profile");
  for (const route of [
    "/appointments",
    "/doctor/schedule",
    "/admin/appointments",
    "/practice/calendar",
  ]) {
    const r = await context.request.get(origin + route, { maxRedirects: 0 });
    assert.equal(r.status(), 307);
  }
  await context.close();
  const fixture = JSON.parse(
    await fs.readFile(path.join(review, "fictional-accounts.json")),
  );
  const front = JSON.parse(
    await fs.readFile(path.join(review, "reception-accounts.json")),
  );
  const roles = [
    ...fixture.clinics[0].accounts.map((a) => ({
      ...a,
      password: fixture.password,
    })),
    {
      ...front.accounts.find((a) => a.role === "receptionist"),
      password: front.password,
    },
  ];
  for (const a of roles) {
    assert(a.email.endsWith("@example.test"));
    const ctx = await browser.newContext({
      viewport: { width: 1024, height: 800 },
    });
    try {
      const p = await ctx.newPage();
      await p.goto(origin + "/access");
      if (a.role === "patient") await shot(p, "sign-in");
      await p.getByLabel("Email address").fill(a.email);
      await p.getByLabel("Password", { exact: true }).fill(a.password);
      await Promise.all([
        p.waitForURL((u) => u.pathname !== "/access"),
        p.getByRole("button", { name: "Sign in", exact: true }).click(),
      ]);
      const routes = {
        patient: ["/appointments", "/doctors"],
        doctor: ["/doctor/schedule"],
        admin: ["/admin/appointments", "/practice/calendar"],
        receptionist: ["/reception"],
      }[a.role];
      for (const route of routes) {
        const r = await p.goto(origin + route);
        assert.equal(r.status(), 200);
        assert.equal(new URL(p.url()).pathname, route);
        await shot(p, a.role + "-" + route.split("/").pop());
      }
      if (a.role === "patient") {
        const href = await p
          .locator(".dd-profile-link")
          .first()
          .getAttribute("href");
        await p.goto(origin + href.split("?")[0] + "/book");
        await p.getByRole("heading", { level: 1 }).waitFor();
        assert(new URL(p.url()).pathname.endsWith("/book"));
        await shot(p, "checkout");
      }
      report.roles.push(a.role);
    } finally {
      await ctx.close();
    }
  }
  const platform = JSON.parse(
    await fs.readFile(path.join(review, "platform-accounts.json")),
  );
  const operator = platform.accounts.find((a) =>
    a.roles.includes("verification"),
  );
  const opContext = await browser.newContext({
    viewport: { width: 1280, height: 900 },
  });
  try {
    const p = await opContext.newPage();
    const { operatorSignIn } = require("./governance-browser.cjs");
    await operatorSignIn(
      p,
      origin,
      operator,
      platform.password,
      "/platform/verification",
    );
    await p.goto(origin + "/platform/verification");
    assert.equal(new URL(p.url()).pathname, "/platform/verification");
    await shot(p, "platform-verification");
    report.roles.push("platform verification");
  } finally {
    await opContext.close();
  }
  // 1280 physical pixels at 200% corresponds to a 640 CSS-pixel viewport.
  const reflow = await browser.newContext({
    viewport: { width: 640, height: 450 },
    deviceScaleFactor: 2,
    reducedMotion: "reduce",
    forcedColors: "active",
  });
  try {
    const p = await reflow.newPage();
    for (const [route, ready] of [
      ["/", ".community-grid"],
      ["/find-care", ".dd-result"],
      ["/clinics", ".market-clinics"],
      ["/for-providers", "main h1"],
    ]) {
      await p.goto(origin + route);
      await p.locator(ready).first().waitFor();
      assert.equal(await p.locator("main h1").count(), 1);
      assert.equal(
        await p.evaluate(
          () => document.documentElement.scrollWidth > innerWidth,
        ),
        false,
      );
      report.states.push(
        "200% equivalent reflow with forced colors and reduced motion " + route,
      );
    }
  } finally {
    await reflow.close();
  }
  for (const route of ["/", "/find-care", "/clinics", "/for-providers"]) {
    for (let sample = 0; sample < 3; sample++) {
      const ctx = await browser.newContext({
        viewport: { width: 390, height: 844 },
        isMobile: true,
      });
      try {
        const p = await ctx.newPage();
        await p.addInitScript(() => {
          window.mobileLab = { lcp: 0, cls: 0 };
          new PerformanceObserver((l) => {
            for (const e of l.getEntries())
              window.mobileLab.lcp = Math.round(e.startTime);
          }).observe({ type: "largest-contentful-paint", buffered: true });
          new PerformanceObserver((l) => {
            for (const e of l.getEntries())
              if (!e.hadRecentInput) window.mobileLab.cls += e.value;
          }).observe({ type: "layout-shift", buffered: true });
        });
        const cdp = await ctx.newCDPSession(p);
        await cdp.send("Network.enable");
        await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
        await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
        await cdp.send("Network.emulateNetworkConditions", {
          offline: false,
          latency: 150,
          downloadThroughput: 200000,
          uploadThroughput: 100000,
        });
        await p.goto(origin + route, { waitUntil: "networkidle" });
        await p.waitForFunction(() => window.mobileLab.lcp > 0);
        report.mobile.push({
          route,
          ...(await p.evaluate(() => window.mobileLab)),
        });
      } finally {
        await ctx.close();
      }
    }
  }
}
(async () => {
  const b = await chromium.launch({ channel: "chrome" });
  try {
    await run(b);
  } finally {
    await b.close();
    await fs.writeFile(
      path.join(out, "journeys.json"),
      JSON.stringify(report, null, 2),
    );
  }
})().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
