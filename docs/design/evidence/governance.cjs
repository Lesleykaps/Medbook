// Read-only review of the fictional candidate at localhost:3476. Run the baseline separately.
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const { gzipSync } = require("node:zlib");
const {
  open,
  newPage,
  clinicSignIn,
  startOperatorSignIn,
  finishOperatorSignIn,
  operatorSignIn,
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
} = require("./governance-browser.cjs");

const rules = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const fixture = async (file) =>
  JSON.parse(await fs.readFile(path.join(review, file), "utf8"));
const canonical = (page) => new URL(page.url()).pathname;

async function inspect(page, width) {
  if (!(await page.evaluate(() => Boolean(window.axe)))) {
    await page.addScriptTag({ path: require.resolve("axe-core/axe.min.js") });
  }
  return page.evaluate(
    async ({ tags, target }) => {
      const { violations } = await window.axe.run(document, {
        runOnly: { type: "tag", values: tags },
      });
      const controls = [
        ...document.querySelectorAll(
          "main a[href],main button,main select,main textarea,main input:not([type=hidden]),main summary",
        ),
      ];
      const small = controls
        .filter((el) => {
          const box = el.getBoundingClientRect();
          if (
            el.disabled ||
            !box.width ||
            !box.height ||
            getComputedStyle(el).visibility === "hidden"
          )
            return false;
          return [el, ...(el.labels ?? [])].every((surface) => {
            const rect = surface.getBoundingClientRect();
            return (
              Math.round(rect.width) < target ||
              Math.round(rect.height) < target
            );
          });
        })
        .map(
          (el) =>
            el.getAttribute("aria-label") ||
            el.name ||
            el.textContent.trim().slice(0, 60),
        );
      const readability = [];
      function textLines(element) {
        const range = document.createRange();
        range.selectNodeContents(element);
        return new Set(
          Array.from(range.getClientRects(), (box) => Math.round(box.top)),
        ).size;
      }
      for (const badge of document.querySelectorAll(".gov-state")) {
        if (/^\S+$/.test(badge.textContent.trim()) && textLines(badge) > 1)
          readability.push("Single-word status wraps inside badge");
      }
      if (innerWidth <= 640) {
        for (const scope of document.querySelectorAll(".gov-scope strong")) {
          if (scope.getBoundingClientRect().width < 120 && textLines(scope) > 2)
            readability.push("Practice filter name wraps into a narrow column");
        }
        for (const heading of document.querySelectorAll("main strong")) {
          if (
            heading.textContent.trim() !==
            "Contact your clinic before this visit."
          )
            continue;
          const notice = heading.parentElement;
          const paragraph = notice.querySelector("p");
          if (
            paragraph &&
            paragraph.getBoundingClientRect().width <
              notice.getBoundingClientRect().width * 0.7
          )
            readability.push(
              "Patient follow-up message wraps beside its heading or link",
            );
        }
      }
      return {
        overflow: Math.max(
          0,
          document.documentElement.scrollWidth - innerWidth,
        ),
        violations: violations.map((v) => ({
          id: v.id,
          targets: v.nodes.map((n) => n.target),
        })),
        minimumControl: target,
        small,
        readability,
      };
    },
    { tags: rules, target: width < 1024 ? 44 : 36 },
  );
}

async function scan(page, name, audit) {
  const headline = page.getByRole("heading", { level: 1 });
  await headline.waitFor();
  const title = await headline.innerText();
  assert.ok(title.trim().length);
  assert.ok(
    !/not found|404|something went wrong|server error|access denied|unavailable/i.test(
      title,
    ),
    name + " rendered an error",
  );
  assert.equal(
    await page
      .locator('input[type="password"]:visible')
      .evaluateAll((fields) => fields.some((f) => Boolean(f.value))),
    false,
    "Passwords must be blank before capture",
  );
  audit.headings[name] = title;
  for (const width of widths) {
    if (screenshots.includes(width)) await capture(page, name, width);
    else await size(page, width);
    const record = await inspect(page, width);
    audit.screens[name + "-" + width] = record;
    if (
      record.overflow ||
      record.violations.length ||
      record.small.length ||
      record.readability.length
    ) {
      console.log("Review", name, width, JSON.stringify(record));
    }
  }
  assert.deepEqual(
    runtimeErrors.get(page),
    [],
    name + " browser runtime errors",
  );
}

async function protectedScreen(page, route, base = origin) {
  const response = await open(page, base, route);
  assert.equal(response.status(), 200, route);
  assert.equal(
    canonical(page),
    new URL(route, base).pathname,
    "Expected " + route + " after authorization",
  );
  assert.match(response.headers()["cache-control"] ?? "", /no-store/, route);
  await page.getByRole("heading", { level: 1 }).waitFor();
  return (await page.locator("h1").first().innerText()).trim();
}

async function keyboardLink(page, link, path) {
  await link.focus();
  assert.equal(
    await link.evaluate((el) => document.activeElement === el),
    true,
  );
  await page.keyboard.press("Enter");
  await page.waitForURL((url) => url.pathname === path);
  await page.getByRole("heading", { level: 1 }).waitFor();
}

async function checkCasePrint(page, caseTitle) {
  await size(page, 390);
  await page.emulateMedia({ media: "print" });
  try {
    assert.ok(
      await page
        .getByRole("heading", { name: caseTitle, exact: true })
        .isVisible(),
    );
    assert.ok(
      await page
        .getByRole("heading", { name: "Submitted credential" })
        .isVisible(),
    );
    assert.equal(
      await page.locator(".gov-account:visible,.gov-form:visible").count(),
      0,
    );
    const printout = await page.pdf({ format: "A4" });
    assert.equal(printout.subarray(0, 5).toString(), "%PDF-");
    return { fromWidth: 390, paper: "A4", bytes: printout.length };
  } finally {
    await page.emulateMedia({ media: "screen" });
  }
}

async function mobileSample(browser, state, screen, route, base = origin) {
  const page = await newPage(browser, base, { storageState: state });
  try {
    const client = await page.context().newCDPSession(page);
    await client.send("Network.enable");
    await client.send("Network.clearBrowserCache");
    await client.send("Network.setCacheDisabled", { cacheDisabled: true });
    await client.send("Network.emulateNetworkConditions", {
      offline: false,
      latency: 150,
      downloadThroughput: 200000,
      uploadThroughput: 93750,
    });
    await client.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    await page.addInitScript((checkout) => {
      window.governanceMetrics = { lcp: 0, cls: 0 };
      if (checkout) {
        const observer = new MutationObserver(() => {
          const option = document.querySelector('input[name="time"]:enabled');
          if (!option || option.closest("[hidden]")) return;
          observer.disconnect();
          requestAnimationFrame(() => {
            window.governanceMetrics.availableTimesRenderedMs = Math.round(performance.now());
          });
        });
        observer.observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden"] });
      }
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          window.governanceMetrics.lcp = entry.startTime;
          window.governanceMetrics.lcpElement = entry.element?.localName;
        }
      }).observe({ type: "largest-contentful-paint", buffered: true });
      let start = -Infinity,
        last = -Infinity,
        score = 0;
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          if (entry.hadRecentInput) continue;
          if (
            entry.startTime - last >= 1000 ||
            entry.startTime - start >= 5000
          ) {
            score = 0;
            start = entry.startTime;
          }
          last = entry.startTime;
          score += entry.value;
          window.governanceMetrics.cls = Math.max(
            window.governanceMetrics.cls,
            score,
          );
        }
      }).observe({ type: "layout-shift", buffered: true });
    }, /checkout/i.test(screen));
    const scripts = [];
    page.on("response", (res) => {
      if (new URL(res.url()).pathname.endsWith(".js")) {
        scripts.push(res.body().then((bytes) => gzipSync(bytes).length));
      }
    });
    await protectedScreen(page, route, base);
    await page.evaluate(() => document.fonts.ready);
    const metrics = await page.evaluate(() => {
      const navigation = performance.getEntriesByType("navigation")[0];
      return {
        ...window.governanceMetrics,
        ttfb: Math.round(navigation.responseStart),
        fcp: performance.getEntriesByName("first-contentful-paint")[0]?.startTime,
        documentBytes: navigation.encodedBodySize,
      };
    });
    assert.ok(metrics.lcp > 0);
    return {
      screen,
      ...metrics,
      gzipJs: (await Promise.all(scripts)).reduce((sum, n) => sum + n, 0),
    };
  } finally {
    await page.context().close();
  }
}

async function reviewCandidate() {
  const [operators, practice] = await Promise.all([
    fixture("platform-accounts.json"),
    fixture("practice-accounts.json"),
  ]);
  const browser = await chromium.launch({ channel: "chrome" });
  const audit = {
    observedAt: new Date().toISOString(),
    headings: {},
    screens: {},
    checks: [],
  };
  const sessions = new Map();
  const casePath =
    "/platform/verification/" + encodeURIComponent(operators.caseId);
  const owner = practice.accounts.find(
    (person) => person.name === "Tariro Manyika",
  );
  assert.ok(
    owner && operators.caseId,
    "Expected the retained fictional case and clinic owner.",
  );
  const performanceOnly = process.argv.includes("--performance");
  const accountFor = (role) => {
    const who = operators.accounts.find((entry) => entry.roles?.includes(role));
    assert.ok(who, "Missing seeded operator permission " + role);
    return who;
  };
  async function as(role) {
    const account = accountFor(role);
    if (sessions.has(account.email)) return sessions.get(account.email);
    const page = await newPage(browser, origin);
    await operatorSignIn(page, origin, account, operators.password);
    sessions.set(account.email, page);
    return page;
  }
  try {
    let officer;
    if (!performanceOnly) {
      const operator = accountFor("verification");
      officer = await newPage(browser, origin);
      await open(officer, origin, "/platform");
      assert.equal(
        canonical(officer),
        "/platform/access",
        "Guest operator entry",
      );
      await scan(officer, "operator-sign-in", audit);
      await startOperatorSignIn(officer, origin, operator, operators.password);
      await scan(officer, "operator-challenge", audit);
      const incomplete = await officer.request.get(
        origin + "/platform/verification",
        { maxRedirects: 0 },
      );
      assert.ok([302, 303, 307, 308, 401, 403].includes(incomplete.status()));
      await finishOperatorSignIn(officer, operator);
      sessions.set(operator.email, officer);
      audit.checks.push(
        "A signed-out visitor and a password-only operator could not open verification. The named reviewer completed a real authenticator challenge.",
      );
      await size(officer, 390);
      const toggle = officer.getByRole("button", {
        name: "Open navigation",
        exact: true,
      });
      await toggle.focus();
      await officer.keyboard.press("Enter");
      const drawer = officer.getByRole("dialog");
      await drawer.waitFor();
      assert.equal(
        await drawer
          .locator(
            'a[href="/platform/audit"],a[href="/platform/subscriptions"]',
          )
          .count(),
        0,
      );
      await keyboardLink(
        officer,
        drawer.getByRole("link", { name: "Verification", exact: true }),
        "/platform/verification",
      );
      audit.checks.push(
        "On a phone-width screen, the reviewer opened the menu and selected Verification using the keyboard. The menu contained only that operator’s available workspaces.",
      );
    } else {
      officer = await as("verification");
    }
    const clinic = await newPage(browser, origin);
    await clinicSignIn(
      clinic,
      origin,
      owner,
      practice.password,
      "/practice/verification",
    );
    if (performanceOnly) {
      const support = await as("support");
      const measurements = [];
      for (const [page, name, route] of [
        [officer, "Operator overview", "/platform"],
        [officer, "Verification case", casePath],
        [clinic, "Practice verification", "/practice/verification"],
        [support, "Support", "/platform/support"],
      ]) {
        const state = await page.context().storageState();
        for (let run = 1; run <= 3; run++) {
          const result = await mobileSample(browser, state, name, route);
          console.log(name, run, result.lcp, result.cls);
          measurements.push({ run, ...result });
        }
      }
      return await writeResult("performance", measurements);
    }
    for (const [role, name, route] of [
      ["verification", "operator-overview", "/platform"],
      ["verification", "verification-queue", "/platform/verification"],
      ["verification", "verification-case", casePath],
      ["operations", "provider-directory", "/platform/providers"],
      ["operations", "practice-directory", "/platform/practices"],
      ["operations", "appointment-operations", "/platform/appointments"],
      ["finance", "subscriptions", "/platform/subscriptions"],
      ["support", "support", "/platform/support"],
      ["audit", "audit-trail", "/platform/audit"],
      ["security", "operator-settings", "/platform/settings"],
      ["operations", "public-content", "/platform/content"],
      ["verification", "operator-account", "/platform/account"],
    ]) {
      const page = await as(role);
      await protectedScreen(page, route);
      await scan(page, name, audit);
    }
    await protectedScreen(clinic, "/practice/verification");
    await scan(clinic, "practice-verification", audit);
    await protectedScreen(clinic, "/practice/support");
    await scan(clinic, "practice-support", audit);
    const patient = practice.accounts.find(
      (person) => person.name === "Tawanda Moyo",
    );
    assert.ok(patient);
    const reporter = await newPage(browser, origin);
    await clinicSignIn(
      reporter,
      origin,
      patient,
      practice.password,
      "/account/support",
    );
    await protectedScreen(reporter, "/account/support");
    await scan(reporter, "patient-support", audit);
    const clinicRead = await clinic.request.get(origin + casePath, {
      maxRedirects: 0,
    });
    assert.ok(
      [302, 303, 307, 308, 401, 403, 404].includes(clinicRead.status()),
    );
    audit.checks.push(
      "A signed-in practice owner could open the submission area. Their clinic session alone could not open the private operator case.",
    );

    const auditTitle = audit.headings["audit-trail"];
    const ledgerTitle = audit.headings.subscriptions;
    assert.ok(
      !accountFor("verification").roles.includes("audit") &&
        !accountFor("verification").roles.includes("finance"),
    );
    for (const [route, title] of [
      ["/platform/audit", auditTitle],
      ["/platform/subscriptions", ledgerTitle],
    ]) {
      const res = await open(officer, origin, route);
      const titles = await officer
        .getByRole("heading", { level: 1 })
        .allTextContents();
      assert.ok(
        [401, 403, 404].includes(res.status()) || !titles.includes(title),
        "Reviewer obtained " + title,
      );
    }
    audit.checks.push(
      "The verification officer could not open restricted audit and subscription data.",
    );
    await protectedScreen(officer, "/platform/verification");
    const caseLink = officer
      .locator('a[href="' + casePath + '"]')
      .filter({ visible: true })
      .first();
    await keyboardLink(officer, caseLink, casePath);
    audit.checks.push("Keyboard navigation opened a real case from the queue.");
    audit.print = await checkCasePrint(
      officer,
      audit.headings["verification-case"],
    );
    audit.checks.push(
      "Chromium generated an A4 case printout from a phone-width view. It retained the submitted credential heading and hid decision forms and account controls.",
    );

    const state = await officer.context().storageState();
    const evidenceButton = officer
      .getByRole("button", { name: "Open evidence", exact: true })
      .first();
    const evidenceRead = officer.waitForResponse(
      (response) =>
        response.request().method() === "GET" &&
        new URL(response.url()).pathname === casePath + "/evidence",
    );
    await evidenceButton.click();
    const document = await evidenceRead;
    assert.equal(document.status(), 200);
    assert.match(document.headers()["cache-control"], /no-store/);
    assert.match(document.headers()["content-security-policy"], /sandbox/);
    assert.match(await document.text(), /^MedBook fictional registry extract/);
    await officer.locator("pre").waitFor();
    for (const width of screenshots)
      await capture(officer, "protected-extract", width);
    audit.checks.push(
      "A reviewer opened a fictional plain-text extract in the protected viewer. The response was sandboxed and marked private, no-store.",
    );
    for (const [engineName, engine, options] of [
      ["Firefox", firefox, {}],
      ["emulated iPhone WebKit", webkit, devices["iPhone 13"]],
    ]) {
      const alternate = await engine.launch();
      try {
        const page = await newPage(alternate, origin, {
          ...options,
          storageState: state,
        });
        await protectedScreen(page, "/platform/verification");
        const link = page
          .locator('a[href="' + casePath + '"]')
          .filter({ visible: true })
          .first();
        await link.click();
        await page.waitForURL((url) => url.pathname === casePath);
        assert.equal(
          await page.getByRole("heading", { level: 1 }).innerText(),
          audit.headings["verification-case"],
        );
        audit.checks.push(
          engineName +
            " opened the verification queue and the same private case using an authenticated session.",
        );
      } finally {
        await alternate.close();
      }
    }
    await size(officer, 1440);
    await protectedScreen(officer, casePath);
    const logout = officer
      .getByRole("button", { name: "Sign out", exact: true })
      .filter({ visible: true })
      .first();
    await logout.click();
    await officer.waitForURL((url) => url.pathname === "/platform/access");
    await officer.goBack({ waitUntil: "networkidle" });
    await officer.waitForURL((url) => url.pathname === "/platform/access");
    assert.equal(
      await officer
        .getByRole("heading", {
          level: 1,
          name: audit.headings["verification-case"],
        })
        .count(),
      0,
    );
    audit.checks.push(
      "After operator sign-out, browser Back required another sign-in before the case could be reopened.",
    );
    await writeResult("verification", audit);
    for (const [name, result] of Object.entries(audit.screens)) {
      assert.equal(result.overflow, 0, name + " horizontal overflow");
      assert.deepEqual(result.violations, [], name + " accessibility");
      assert.deepEqual(result.small, [], name + " target sizes");
      assert.deepEqual(result.readability, [], name + " text layout");
    }
    console.log(
      Object.keys(audit.screens).length,
      "screen/width checks;",
      audit.checks.length,
      "access and interaction checks.",
    );
  } finally {
    await browser.close();
  }
}

module.exports = { scan, mobileSample };
if (require.main === module) {
  reviewCandidate().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
