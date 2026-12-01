const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const { createHmac } = require("node:crypto");
const { chromium, firefox, webkit, devices } = require(
  process.env.MEDBOOK_AUDIT_PLAYWRIGHT ||
    path.resolve(".medbook/browser-tools/node_modules/playwright-core"),
);

const origin = "http://localhost:3476";
const output = process.env.MEDBOOK_QA_OUTPUT || path.join(__dirname, "governance");
const review = path.resolve(".medbook/design-review");
const widths = [320, 390, 768, 1440, 1920];
const screenshots = [390, 1440];
const runtimeErrors = new WeakMap();
const writeResult = async (name, result) => {
  await fs.mkdir(output, { recursive: true });
  await fs.writeFile(
    path.join(output, name + ".json"),
    JSON.stringify(result, null, 2) + "\n",
  );
};

async function open(page, base, route) {
  assert.ok(["localhost", "127.0.0.1"].includes(new URL(base).hostname));
  return page.goto(new URL(route, base).href, {
    waitUntil: "networkidle",
    timeout: 60000,
  });
}

async function newPage(browser, base, options = {}) {
  const context = await browser.newContext({
    locale: "en-GB",
    timezoneId: "Africa/Harare",
    viewport: { width: 390, height: 844 },
    reducedMotion: "reduce",
    serviceWorkers: "block",
    ...options,
  });
  await context.route("**/*", (request) =>
    new URL(request.request().url()).origin === base
      ? request.continue()
      : request.abort(),
  );
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  const errors = [];
  runtimeErrors.set(page, errors);
  page.on("pageerror", (error) =>
    errors.push(error.name || "Browser runtime error"),
  );
  return page;
}

async function clinicSignIn(page, base, account, password, next) {
  assert.ok(account.email.endsWith("@example.test"));
  await open(page, base, "/access?next=" + encodeURIComponent(next));
  await page.getByLabel("Email address").fill(account.email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL((url) => url.pathname !== "/access");
}

// Independent RFC 6238 client for the fictional authenticator.
function totp(secret, time = Date.now()) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const bits = secret
    .toUpperCase()
    .replace(/[\s=]/g, "")
    .split("")
    .map((letter) => {
      const n = alphabet.indexOf(letter);
      assert.notEqual(
        n,
        -1,
        "Invalid base32 character in fictional authenticator",
      );
      return n.toString(2).padStart(5, "0");
    })
    .join("");
  const key = Buffer.from(bits.match(/.{8}/g).map((byte) => parseInt(byte, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(time / 30000)));
  const hash = createHmac("sha1", key).update(counter).digest();
  const offset = hash[hash.length - 1] & 15;
  return String((hash.readUInt32BE(offset) & 0x7fffffff) % 1000000).padStart(
    6,
    "0",
  );
}
assert.equal(totp("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ", 59000), "287082");

async function startOperatorSignIn(
  page,
  base,
  account,
  password,
  next = "/platform",
) {
  assert.ok(account.email.endsWith("@example.test"));
  await open(page, base, "/platform/access?next=" + encodeURIComponent(next));
  const form = page
    .locator("form")
    .filter({ has: page.locator('input[name="password"]') });
  await form.locator('input[name="email"]').fill(account.email);
  await form
    .locator('input[name="password"]')
    .fill(account.password ?? password);
  const [response] = await Promise.all([
    page.waitForResponse(
      (res) =>
        res.request().method() === "POST" &&
        new URL(res.url()).pathname === "/platform/access/session",
    ),
    form.getByRole("button", { name: "Continue", exact: true }).click(),
  ]);
  assert.equal(
    response.status(),
    303,
    "The normal browser password form must reach the operator challenge",
  );
  assert.equal(
    new URL(response.headers().location, base).pathname,
    "/platform/access/challenge",
  );
  await page.waitForURL((url) => url.pathname === "/platform/access/challenge");
  await page.locator('input[name="code"]').waitFor();
}

async function finishOperatorSignIn(page, account) {
  const field = page.locator('input[name="code"]');
  for (let attempt = 0; attempt < 2; attempt++) {
    await field.fill(totp(account.totpSecret));
    await page
      .getByRole("button", { name: "Verify code", exact: true })
      .click();
    await page.waitForLoadState("networkidle");
    if (new URL(page.url()).pathname !== "/platform/access/challenge") return;
    // A recent visual run may have consumed the current time step.
    if (attempt === 0)
      await new Promise((done) =>
        setTimeout(done, 31000 - (Date.now() % 30000)),
      );
  }
  assert.fail(
    "The fictional authenticator's fresh code did not establish an operator session.",
  );
}

async function operatorSignIn(
  page,
  base,
  account,
  password,
  next = "/platform",
) {
  await startOperatorSignIn(page, base, account, password, next);
  await finishOperatorSignIn(page, account);
}

async function size(page, width) {
  await page.setViewportSize({ width, height: width >= 1440 ? 900 : 844 });
  await page.evaluate(() => document.fonts.ready);
}

async function capture(page, name, width) {
  await fs.mkdir(output, { recursive: true });
  await size(page, width);
  await page.screenshot({
    path: path.join(output, name + "-" + width + ".png"),
    fullPage: true,
    animations: "disabled",
  });
}

module.exports = {
  open,
  newPage,
  clinicSignIn,
  startOperatorSignIn,
  finishOperatorSignIn,
  operatorSignIn,
  totp,
  size,
  capture,
  writeResult,
  origin,
  review,
  widths,
  screenshots,
  runtimeErrors,
  chromium,
  firefox,
  webkit,
  devices,
};
