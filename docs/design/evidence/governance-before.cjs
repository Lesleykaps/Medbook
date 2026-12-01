// Run on the retained Stage 3B build, before introducing the operator namespace.
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs/promises");
const {
  open,
  newPage,
  clinicSignIn,
  capture,
  writeResult,
  screenshots,
  chromium,
  origin,
  review,
} = require("./governance-browser.cjs");

async function before() {
  const practice = JSON.parse(
    await fs.readFile(path.join(review, "practice-accounts.json"), "utf8"),
  );
  const owner = practice.accounts.find(
    (person) => person.name === "Tariro Manyika",
  );
  assert.ok(owner);
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const page = await newPage(browser, origin);
    await clinicSignIn(
      page,
      origin,
      owner,
      practice.password,
      "/practice/settings",
    );
    await open(page, origin, "/practice/settings?branch=ridgeway");
    await page
      .getByRole("heading", { level: 1, name: "Practice settings" })
      .waitFor();
    const verificationEntryCount = await page
      .locator("a[href^='/practice/verification']")
      .count();
    assert.equal(verificationEntryCount, 0);
    for (const width of screenshots)
      await capture(page, "before-practice-settings", width);
    const routes = {};
    for (const [name, route] of [
      ["platform", "/platform"],
      ["practice-verification", "/practice/verification"],
    ]) {
      const response = await open(page, origin, route);
      assert.equal(
        response.status(),
        404,
        route + " should be absent in the baseline",
      );
      routes[route] = response.status();
      for (const width of screenshots)
        await capture(page, "before-" + name, width);
    }
    const billing = JSON.parse(
      await fs.readFile(path.join(review, "billing-accounts.json"), "utf8"),
    );
    const legacyReviewer = billing.accounts.find(
      (person) => person.role === "reviewer",
    );
    assert.ok(legacyReviewer);
    const finance = await newPage(browser, origin);
    await open(finance, origin, "/finance/subscriptions");
    assert.equal(new URL(finance.url()).pathname, "/access");
    for (const width of screenshots)
      await capture(finance, "before-finance-access", width);
    await clinicSignIn(
      finance,
      origin,
      legacyReviewer,
      billing.password,
      "/finance/subscriptions",
    );
    await open(finance, origin, "/finance/subscriptions");
    await finance
      .getByRole("heading", { level: 1, name: "Payment reconciliation" })
      .waitFor();
    for (const width of screenshots)
      await capture(finance, "before-finance-review", width);
    await writeResult("before", {
      observedAt: new Date().toISOString(),
      account: "Fictional clinic owner",
      practiceSettings: "/practice/settings?branch=ridgeway",
      verificationEntryCount,
      routes,
      widths: screenshots,
      financeEntry: "/finance/subscriptions",
      financeSignIn: "/access",
      financeAuthentication: "Clinic email and password",
    });
    console.log(
      "Captured ten baselines, including the prior finance sign-in and review workflow.",
    );
  } finally {
    await browser.close();
  }
}

before().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
