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
