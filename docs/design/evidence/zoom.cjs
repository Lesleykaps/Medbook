const fs = require("fs/promises"),
  path = require("path"),
  os = require("os"),
  assert = require("node:assert/strict");
const { chromium } = require(
  process.env.MEDBOOK_AUDIT_PLAYWRIGHT ||
    path.resolve(".medbook/browser-tools/node_modules/playwright-core"),
);
// Run against a loopback synthetic preview. The test changes browser zoom in its own disposable profile.
const preview = new URL(
  process.env.MEDBOOK_AUDIT_ORIGIN || "http://127.0.0.1:3000",
);
assert.ok(
  preview.protocol === "http:" &&
    ["127.0.0.1", "localhost", "[::1]"].includes(preview.hostname) &&
    !preview.username &&
    !preview.password,
  "A loopback preview is required",
);
const base = preview.origin;
(async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "medbook-zoom-"));
  const ext = path.join(root, "extension");
  await fs.mkdir(ext);
  await fs.writeFile(
    path.join(ext, "manifest.json"),
    JSON.stringify({
      manifest_version: 3,
      name: "Local MedBook zoom check",
      version: "1.0",
      background: { service_worker: "background.js" },
    }),
  );
  await fs.writeFile(
    path.join(ext, "background.js"),
    "chrome.runtime.onInstalled.addListener(() => {});",
  );
  let ctx;
  try {
    ctx = await chromium.launchPersistentContext(path.join(root, "profile"), {
      channel: "chromium",
      headless: true,
      viewport: null,
      args: [
        "--window-size=1280,900",
        "--disable-extensions-except=" + ext,
        "--load-extension=" + ext,
      ],
    });
    const p = await ctx.newPage();
    await p.goto(base + "/", { waitUntil: "networkidle" });
    const sw =
      ctx.serviceWorkers()[0] ??
      (await ctx.waitForEvent("serviceworker", { timeout: 10000 }));
    const original = await p.evaluate(() => innerWidth);
    const zoom = await sw.evaluate(async () => {
      const [tab] = await chrome.tabs.query({
        active: true,
        lastFocusedWindow: true,
      });
      await chrome.tabs.setZoom(tab.id, 2);
      return chrome.tabs.getZoom(tab.id);
    });
    assert.equal(zoom, 2);
    await p.waitForFunction((w) => innerWidth <= w * 0.52, original, {
      timeout: 4000,
    });
    const pages = [];
    async function at(route) {
      await p.goto(base + route, { waitUntil: "networkidle" });
    }
    async function measure(screen) {
      const view = await p.evaluate(() => ({
        viewport: innerWidth,
        document: document.documentElement.scrollWidth,
      }));
      assert.ok(
        view.document <= view.viewport,
        screen + ": " + JSON.stringify(view),
      );
      pages.push({ screen, ...view });
    }
    if (process.env.MEDBOOK_RELEASE_ZOOM === "1") {
      const {
        clinicSignIn,
        operatorSignIn,
        review,
      } = require("./governance-browser.cjs");
      const accounts = async (file) =>
        JSON.parse(
          await fs.readFile(path.join(review, file + "-accounts.json"), "utf8"),
        );
      const practice = await accounts("practice"),
        directory = await accounts("fictional"),
        platform = await accounts("platform");
      const record = async (name, route) => {
        await at(route);
        assert.equal(new URL(p.url()).pathname, new URL(route, base).pathname);
        await p.getByRole("heading", { level: 1 }).first().waitFor();
        await measure(name);
      };
      await record("Public homepage", "/");
      await record("Public directory", "/find-care");
      await record("Sign in", "/access");
      const dental = directory.clinics.find(
        (c) => c.slug === "borrowdale-dental-practice",
      );
      await clinicSignIn(
        p,
        base,
        dental.accounts.find((a) => a.role === "patient"),
        directory.password,
        "/patient",
      );
      await record("Booking", "/doctors/dr-farai-mutasa/book");
      await record("My appointments", "/appointments");
      for (const [name, title, route] of [
        ["Dr. Nyasha Gondo", "Practitioner schedule", "/doctor/schedule"],
        ["Rudo Nyoni", "Reception diary", "/reception"],
        ["Tariro Manyika", "Practice calendar", "/practice/calendar"],
      ]) {
        await ctx.clearCookies();
        await clinicSignIn(
          p,
          base,
          practice.accounts.find((a) => a.name === name),
          practice.password,
          route,
        );
        await record(title, route);
      }
      await ctx.clearCookies();
      await operatorSignIn(
        p,
        base,
        platform.accounts.find((a) => a.roles.includes("verification")),
        platform.password,
      );
      await record("Platform verification queue", "/platform/verification");
      const result = {
        observedAt: new Date().toISOString(),
        browser: ctx.browser()?.version(),
        zoom,
        original,
        pages,
        method: "Chromium native tab zoom, loopback fictional accounts",
      };
      await fs.writeFile(
        path.join(__dirname, "release", "zoom.json"),
        JSON.stringify(result, null, 2) + "\n",
      );
      console.log(pages.length + " routes passed at native 200% zoom.");
      return;
    }
    await measure("Guest homepage");
    await at("/access");
    await measure("Sign in");
    await at("/preview/foundations");
    await measure("Component gallery");
    await at("/preview/start?next=/doctors");
    await at("/doctors");
    await measure("Doctor directory");
    const doctor = await p
      .locator('a[href^="/doctors/"]')
      .first()
      .getAttribute("href");
    await at(doctor);
    await measure("Patient booking");
    await at("/appointments");
    await measure("Patient appointments");
    await at("/workspace?view=doctor");
    await p.getByRole("button", { name: "Open doctor preview" }).click();
    await p.waitForURL((u) => u.pathname === "/doctor/schedule");
    await measure("Practitioner schedule");
    await at("/doctor/availability");
    await measure("Practitioner availability");
    await at("/workspace?view=admin");
    await p.getByRole("button", { name: "Open admin preview" }).click();
    await p.waitForURL((u) => u.pathname === "/admin/appointments");
    await measure("Clinic register");
    await at("/admin/availability");
    await measure("Clinic availability");
    console.log(
      JSON.stringify({
        browser: await ctx.browser()?.version(),
        zoom,
        original,
        fixture: "isolated loopback demo",
        method: "Chromium tab zoom API in a fresh temporary profile",
        pages,
      }),
    );
  } finally {
    await ctx?.close();
    const absolute = await fs.realpath(root);
    if (
      path.dirname(absolute) === (await fs.realpath(os.tmpdir())) &&
      /^medbook-zoom-[a-zA-Z0-9]{6}$/.test(path.basename(absolute))
    )
      await fs.rm(absolute, {
        recursive: true,
        force: true,
        maxRetries: 8,
        retryDelay: 150,
      });
  }
})().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
