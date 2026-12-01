const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const { gzipSync } = require("node:zlib");
const {
  chromium,
  newPage,
  open,
  origin,
  clinicSignIn,
  review,
} = require("./governance-browser.cjs");

async function observe(page) {
  await page.addInitScript(() => {
    window.releaseLab = { lcp: 0, cls: 0, interactions: [] };
    const state = window.releaseLab;
    let start = 0,
      last = 0,
      sum = 0;
    new PerformanceObserver((list) => {
      for (const item of list.getEntries()) {
        state.lcp = Math.round(item.startTime);
        state.lcpElement = item.element?.localName;
      }
    }).observe({ type: "largest-contentful-paint", buffered: true });
    new PerformanceObserver((list) => {
      for (const item of list.getEntries()) {
        if (item.hadRecentInput) continue;
        if (
          !sum ||
          item.startTime - last >= 1000 ||
          item.startTime - start >= 5000
        ) {
          sum = 0;
          start = item.startTime;
        }
        last = item.startTime;
        sum += item.value;
        state.cls = Math.max(state.cls, sum);
      }
    }).observe({ type: "layout-shift", buffered: true });
    new PerformanceObserver((list) => {
      for (const item of list.getEntries())
        if (item.interactionId) state.interactions.push(item.duration);
    }).observe({ type: "event", durationThreshold: 16, buffered: true });
  });
}
const scenarios = [
  {
    label: "Homepage",
    route: "/",
    action: async (p) => {
      const field = p.locator("input[name=q]");
      await field.click();
      await field.pressSequentially("dentist", { delay: 90 });
      assert.equal(await field.inputValue(), "dentist");
    },
  },
  {
    label: "Public directory",
    route: "/find-care",
    action: async (p) => {
      await p.getByRole("button", { name: /^Filters/ }).click();
      await p.getByRole("dialog").waitFor();
      await p.getByRole("button", { name: "Close filters" }).click();
    },
  },
  {
    label: "Patient checkout",
    route: "/doctors/dr-farai-mutasa/book",
    action: async (p) => {
      const time = p.locator('input[name="time"]:enabled').first();
      await time.check();
      assert.ok(await time.isChecked());
    },
  },
];
const providerScenarios = [
  {
    label: "MedBook Pro",
    route: "/for-providers",
    action: async (p) => {
      const faq = p.locator("details").first();
      await faq.locator("summary").click();
      assert.equal(await faq.evaluate((el) => el.open), true);
    },
  },
  {
    label: "Practice pricing",
    route: "/pricing",
    action: async (p) => {
      const signup = p.getByRole("link", { name: "Set up your practice" });
      assert.equal(await signup.getAttribute("href"), "/for-providers/signup");
      await signup.focus();
      await p.keyboard.press("Tab");
    },
  },
  {
    label: "Provider signup",
    route: "/for-providers/signup",
    action: async (p) => {
      const field = p.getByLabel("Work email address");
      await field.click();
      await field.pressSequentially("clinic@example.test", { delay: 40 });
      assert.equal(await field.inputValue(), "clinic@example.test");
    },
  },
];
async function patientCookies(browser) {
  const records = JSON.parse(
    await fs.readFile(path.join(review, "fictional-accounts.json"), "utf8"),
  );
  const dental = records.clinics.find(
    (c) => c.slug === "borrowdale-dental-practice",
  );
  const auth = await newPage(browser, origin);
  await clinicSignIn(
    auth,
    origin,
    dental.accounts.find((a) => a.role === "patient"),
    records.password,
    "/patient",
  );
  const cookies = await auth.context().cookies();
  await auth.context().close();
  return cookies;
}
async function main() {
  const provider = process.env.MEDBOOK_MOBILE_SCOPE === "provider-onboarding";
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const cookies = provider ? [] : await patientCookies(browser);
    const report = {
      observedAt: new Date().toISOString(),
      browser: browser.version(),
      method:
        "Three cold navigations per route at 390 × 844. 150 ms simulated latency, 1.6 Mbps down, 0.75 Mbps up, 4× CPU slowdown. Event durations are observed laboratory interactions; the 16 ms reporting floor and small sample preclude field INP.",
      routes: [],
    };
    for (const item of provider ? providerScenarios : scenarios) {
      const runs = [];
      for (let i = 0; i < 3; i++) {
        const page = await newPage(browser, origin, {
          viewport: { width: 390, height: 844 },
          isMobile: true,
          hasTouch: true,
          deviceScaleFactor: 2,
        });
        try {
          if (item === scenarios[2]) await page.context().addCookies(cookies);
          const cdp = await page.context().newCDPSession(page);
          await cdp.send("Network.enable");
          await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
          await cdp.send("Network.emulateNetworkConditions", {
            offline: false,
            latency: 150,
            downloadThroughput: 200000,
            uploadThroughput: 93750,
          });
          await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
          await observe(page);
          const js = [];
          page.on("response", (r) => {
            if (new URL(r.url()).pathname.endsWith(".js") && r.ok())
              js.push(r.body().then((b) => gzipSync(b).length));
          });
          const response = await open(page, origin, item.route);
          assert.equal(response.status(), 200);
          assert.equal(new URL(page.url()).pathname, item.route);
          await page.evaluate(() => document.fonts.ready);
          await page.waitForFunction(() => window.releaseLab?.lcp > 0);
          await item.action(page);
          await page.evaluate(
            () =>
              new Promise((done) =>
                requestAnimationFrame(() => requestAnimationFrame(done)),
              ),
          );
          const lab = await page.evaluate(() => window.releaseLab);
          let hero;
          if (item === scenarios[0]) {
            hero = await page.locator(".market-hero-photo img").evaluate((image) => ({
              file: new URL(image.currentSrc).pathname,
              bytes: performance.getEntriesByName(image.currentSrc).at(-1)?.encodedBodySize,
            }));
            assert.equal(hero.file, "/clinic-editorial-small.webp");
            assert.ok(hero.bytes > 0 && hero.bytes <= 180000);
          }
          runs.push({
            ...(hero ? { hero } : {}),
            lcpMs: lab.lcp,
            lcpElement: lab.lcpElement,
            cls: Number(lab.cls.toFixed(4)),
            longestObservedInteractionMs: lab.interactions.length
              ? Math.max(...lab.interactions)
              : null,
            observedEvents: lab.interactions.length,
            gzipJsBytes: (await Promise.all(js)).reduce((a, b) => a + b, 0),
          });
        } finally {
          await page.context().close();
        }
      }
      const upper = (key) => Math.max(...runs.map((r) => r[key]));
      report.routes.push({
        label: item.label,
        route: item.route,
        runs,
        p75LabLcpMs: upper("lcpMs"),
        p75LabCls: upper("cls"),
        peakGzipJsBytes: upper("gzipJsBytes"),
      });
    }
    const output = process.env.MEDBOOK_QA_OUTPUT || path.join(__dirname, provider ? "provider-onboarding" : "release");
    await fs.mkdir(output, { recursive: true });
    await fs.writeFile(
      path.join(output, "mobile.json"),
      JSON.stringify(report, null, 2) + "\n",
    );
    console.log(
      report.routes.map(({ label, p75LabLcpMs, p75LabCls }) => ({
        label,
        p75LabLcpMs,
        p75LabCls,
      })),
    );
    if (!provider) {
      for (const { label, p75LabLcpMs, p75LabCls } of report.routes) {
        assert.ok(p75LabLcpMs <= 2500, label + " exceeded the 2.5-second lab LCP target");
        assert.ok(p75LabCls <= 0.1, label + " exceeded the 0.1 layout-shift target");
      }
    }
  } finally {
    await browser.close();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
