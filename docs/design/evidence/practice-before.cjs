// Capture package 3A's baseline from the running package 2D fictional review.
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const { chromium } = require(
  process.env.MEDBOOK_AUDIT_PLAYWRIGHT ||
    path.resolve(".medbook/browser-tools/node_modules/playwright-core"),
);

const origin = "http://localhost:3476";
const output = path.join(__dirname, "practice");
const screens = [
  {
    role: "doctor",
    route: "/doctor/schedule",
    title: "My schedule",
    slug: "doctor-schedule",
  },
  {
    role: "admin",
    route: "/admin/availability",
    title: "Availability",
    slug: "admin-availability",
  },
  {
    role: "receptionist",
    route: "/reception",
    title: "Daily queue",
    slug: "reception",
  },
];

async function capture(browser, fixture, screen) {
  const member = fixture.accounts.find(
    (account) => account.role === screen.role,
  );
  assert.ok(member, "Expected fictional member for " + screen.role);
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    locale: "en-GB",
    timezoneId: "Africa/Harare",
    serviceWorkers: "block",
    reducedMotion: "reduce",
  });
  try {
    await context.route("**/*", (route) =>
      new URL(route.request().url()).origin === origin
        ? route.continue()
        : route.abort(),
    );
    const page = await context.newPage();
    await page.goto(origin + "/access");
    await page
      .getByRole("textbox", { name: "Email address" })
      .fill(member.email);
    await page.getByLabel("Password", { exact: true }).fill(fixture.password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await page.waitForURL((url) => url.pathname !== "/access");
    await page.goto(origin + screen.route, { waitUntil: "networkidle" });
    assert.equal(new URL(page.url()).pathname, screen.route);
    await page.getByRole("heading", { name: screen.title, level: 1 }).waitFor();
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
      await page.evaluate(() => document.fonts.ready);
      const metrics = await page.evaluate(() => ({
        overflow: document.documentElement.scrollWidth - innerWidth,
        height: document.documentElement.scrollHeight,
      }));
      const file = "before-" + screen.slug + "-" + width + ".png";
      await page.screenshot({
        path: path.join(output, file),
        fullPage: true,
        animations: "disabled",
      });
      console.log(file, metrics);
    }
  } finally {
    await context.close();
  }
}

async function main() {
  const fixture = JSON.parse(
    await fs.readFile(".medbook/design-review/reception-accounts.json", "utf8"),
  );
  assert.equal(fixture.clinic, "Milton Park Medical Rooms");
  await fs.mkdir(output, { recursive: true });
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    for (const screen of screens) await capture(browser, fixture, screen);
  } finally {
    await browser.close();
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
