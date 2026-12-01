const fs = require("node:fs/promises");
const path = require("node:path");
const assert = require("node:assert/strict");
const { chromium, firefox, webkit } = require(
  process.env.MEDBOOK_AUDIT_PLAYWRIGHT ||
    path.resolve(".medbook/browser-tools/node_modules/playwright-core"),
);
const out = path.resolve("docs/design/modern-care");
const urls = ["/", "/find-care", "/clinics", "/for-providers"];
const origin = "http://127.0.0.1:3486";
const checks = [];
async function measure(browser, engine) {
  const page = await browser.newPage();
  try {
    for (const route of urls) {
      const response = await page.goto(origin + route);
      assert.equal(response.status(), 200);
      if (route === "/")
        await page
          .getByRole("heading", { name: "Browse by speciality" })
          .waitFor();
      if (route === "/find-care")
        await page.locator(".dd-result").first().waitFor();
      if (route === "/clinics")
        await page.locator(".market-clinics li").first().waitFor();
      await page.evaluate(() => document.fonts.ready);
      for (const width of engine === "Chrome"
        ? [320, 360, 390, 768, 1024, 1280, 1440, 1920]
        : [390, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        const overflow = await page.evaluate(() =>
          Math.max(0, document.documentElement.scrollWidth - innerWidth),
        );
        const item = { engine, route, width, overflow };
        if (engine === "Chrome" && [390, 768, 1024, 1440].includes(width)) {
          await page.screenshot({
            path: path.join(
              out,
              "after-" + (route.slice(1) || "home") + "-" + width + ".jpg",
            ),
            type: "jpeg",
            quality: 74,
            fullPage: true,
          });
          await page.addScriptTag({
            path:
              process.env.MEDBOOK_AUDIT_AXE ||
              path.resolve(".medbook/modern-axe.js"),
          });
          item.accessibility = await page.evaluate(async () =>
            (
              await window.axe.run(document, {
                runOnly: {
                  type: "tag",
                  values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"],
                },
              })
            ).violations.map((v) => ({
              rule: v.id,
              targets: v.nodes.map((n) => n.target),
            })),
          );
        }
        checks.push(item);
      }
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(origin);
    const toggle = page.getByRole("button", { name: "Open navigation" });
    await toggle.click();
    assert(await page.getByRole("dialog").isVisible());
    for (const key of ["Shift+Tab", ...Array(8).fill("Tab")]) {
      await page.keyboard.press(key);
      assert(
        await page.evaluate(() =>
          Boolean(document.activeElement?.closest("dialog")),
        ),
        "Focus stays inside the open menu",
      );
    }
    await page.keyboard.press("Escape");
    await page.waitForFunction(
      () =>
        document.activeElement?.getAttribute("aria-label") ===
        "Open navigation",
    );
    await page.getByRole("searchbox").fill("dentistry");
    await page
      .getByRole("button", { name: "Find a doctor", exact: true })
      .click();
    assert.equal(new URL(page.url()).searchParams.get("q"), "dentistry");
    const card = page.locator(".dd-result").first();
    await card.getByRole("link", { name: /View profile/ }).click();
    await page.waitForURL((u) => u.pathname.startsWith("/clinics/"));
    await page.goto(origin + "/clinics");
    await page.getByLabel("Clinic or service").fill("unknown-clinic-999");
    await page.getByRole("button", { name: "Search clinics" }).click();
    await page
      .getByRole("heading", { name: "No clinics match your search" })
      .waitFor();
    checks.push({ engine, menuAndSearch: "passed" });
  } finally {
    await page.close();
  }
}
(async () => {
  for (const [engine, type, options] of [
    ["Chrome", chromium, { channel: "chrome" }],
    ["Firefox", firefox, {}],
    ["WebKit", webkit, {}],
  ]) {
    let browser;
    try {
      browser = await type.launch(options);
      await measure(browser, engine);
    } catch (e) {
      checks.push({ engine, error: e.message.slice(0, 350) });
    } finally {
      await browser?.close();
      await fs.writeFile(
        path.join(out, "checks.json"),
        JSON.stringify(checks, null, 2),
      );
    }
  }
  const issues = checks.filter(
    (c) => c.error || c.overflow || c.accessibility?.length,
  );
  console.log(JSON.stringify({ checked: checks.length, issues }, null, 2));
  if (issues.length) process.exitCode = 1;
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
