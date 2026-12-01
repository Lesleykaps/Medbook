const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const {
  origin,
  review,
  chromium,
  firefox,
  webkit,
  devices,
  newPage,
  open,
  clinicSignIn,
  operatorSignIn,
  runtimeErrors,
} = require("./governance-browser.cjs");
const out = process.env.MEDBOOK_QA_OUTPUT || path.join(__dirname, "release");
const readFixture = async (name) =>
  JSON.parse(
    await fs.readFile(path.join(review, name + "-accounts.json"), "utf8"),
  );
const axePath = require.resolve("axe-core/axe.min.js");
const widths = [320, 768, 1440, 1920];

async function view(page, key, route, screens) {
  const response = await open(page, origin, route);
  assert.equal(response.status(), 200, key);
  assert.equal(
    new URL(page.url()).pathname,
    new URL(route, origin).pathname,
    key,
  );
  await measure(page, key, screens);
}
async function measure(page, key, screens) {
  const heading = page.getByRole("heading", { level: 1 }).first();
  await heading.waitFor();
  const title = await heading.innerText();
  assert.ok(
    title.length &&
      !/not found|something went wrong|access denied/i.test(title),
    key,
  );
  assert.equal(
    await page
      .locator("input[type=password]")
      .evaluateAll((fields) => fields.some((f) => f.value)),
    false,
  );
  await page.addScriptTag({ path: axePath });
  for (const width of widths) {
    await page.setViewportSize({ width, height: width === 768 ? 1024 : 900 });
    await page.evaluate(() => document.fonts.ready);
    if (width === 768)
      await page.screenshot({
        path: path.join(out, key + "-768.png"),
        fullPage: true,
        animations: "disabled",
      });
    const check = await page.evaluate(async () => {
      const axeResult = await window.axe.run(document, {
        runOnly: {
          type: "tag",
          values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"],
        },
      });
      return {
        overflow: Math.max(
          0,
          document.documentElement.scrollWidth - innerWidth,
        ),
        axe: axeResult.violations.map((v) => ({
          rule: v.id,
          selectors: v.nodes.map((n) => n.target),
        })),
      };
    });
    screens.push({ screen: key, width, heading: title, ...check });
  }
  assert.deepEqual(runtimeErrors.get(page), [], key + " runtime errors");
}
async function guestJourney(engine, options, deviceOptions, name) {
  const browser = await engine.launch(options);
  try {
    const page = await newPage(browser, origin, deviceOptions);
    await open(page, origin, "/find-care?speciality=dentistry");
    const result = page
      .locator(
        'main a[href^="/clinics/borrowdale-dental-practice/dr-farai-mutasa"]',
      )
      .filter({ visible: true })
      .first();
    await result.focus();
    await page.keyboard.press("Enter");
    await page.waitForURL(
      (u) =>
        u.pathname === "/clinics/borrowdale-dental-practice/dr-farai-mutasa",
    );
    const link = page
      .getByRole("link", { name: "Book appointment", exact: true })
      .filter({ visible: true })
      .first();
    const expected = await link.getAttribute("href");
    await link.focus();
    await page.keyboard.press("Enter");
    await page.waitForURL(
      (u) =>
        u.pathname === "/access" && u.searchParams.get("next") === expected,
    );
    await page.getByLabel("Email address").waitFor();
    await page.context().setOffline(true);
    await page.getByText("You’re offline", { exact: true }).waitFor();
    await page.context().setOffline(false);
    await page
      .getByText("You’re offline", { exact: true })
      .waitFor({ state: "hidden" });
    assert.deepEqual(runtimeErrors.get(page), []);
    return {
      browser: name,
      version: browser.version(),
      keyboardSearchToProfile: true,
      verifiedBookingHandoff: true,
      offlineThenOnline: true,
    };
  } finally {
    await browser.close();
  }
}
async function main() {
  await fs.mkdir(out, { recursive: true });
  const [practice, fictional, operators] = await Promise.all(
    ["practice", "fictional", "platform"].map(readFixture),
  );
  const audit = {
    observedAt: new Date().toISOString(),
    fixture: "Retained local fictional rehearsal",
    screens: [],
    browsers: [],
  };
  await fs.mkdir(out, { recursive: true });
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const guest = await newPage(browser, origin);
    for (const [key, route] of [
      ["home", "/"],
      ["search", "/find-care?speciality=dentistry"],
      ["public-profile", "/clinics/borrowdale-dental-practice/dr-farai-mutasa"],
      ["access", "/access"],
    ])
      await view(guest, key, route, audit.screens);
    const dental = fictional.clinics.find(
      (c) => c.slug === "borrowdale-dental-practice",
    );
    const booker = await newPage(browser, origin);
    await clinicSignIn(
      booker,
      origin,
      dental.accounts.find((a) => a.role === "patient"),
      fictional.password,
      "/patient",
    );
    await view(
      booker,
      "booking",
      "/doctors/dr-farai-mutasa/book",
      audit.screens,
    );
    await booker.locator('input[name="time"]:enabled').first().check();
    await booker
      .getByRole("button", { name: "Review appointment", exact: true })
      .click();
    await booker
      .getByRole("heading", { name: "Review your appointment" })
      .waitFor();
    await measure(booker, "booking-review", audit.screens);
    const sample = practice.samples.find((s) => s.branch === "pilot-clinic");
    const entries = [
      [
        "Tawanda Moyo",
        [
          ["patient-overview", "/patient"],
          ["appointment", "/appointments/" + sample.reference],
        ],
      ],
      [
        "Dr. Nyasha Gondo",
        [
          ["doctor-schedule", "/doctor/schedule"],
          ["doctor-availability", "/doctor/availability"],
        ],
      ],
      [
        "Rudo Nyoni",
        [
          ["reception", "/reception"],
          ["assisted-booking", "/reception/new"],
        ],
      ],
      [
        "Tariro Manyika",
        [
          ["practice-settings", "/practice/settings"],
          ["calendar", "/practice/calendar"],
          ["billing", "/practice/billing"],
        ],
      ],
    ];
    for (const [name, routes] of entries) {
      const page = await newPage(browser, origin);
      await clinicSignIn(
        page,
        origin,
        practice.accounts.find((a) => a.name === name),
        practice.password,
        routes[0][1],
      );
      for (const [key, route] of routes)
        await view(page, key, route, audit.screens);
    }
    const op = await newPage(browser, origin);
    await operatorSignIn(
      op,
      origin,
      operators.accounts.find((a) => a.roles.includes("verification")),
      operators.password,
    );
    await view(
      op,
      "verification",
      "/platform/verification/" + operators.caseId,
      audit.screens,
    );
    const robots = await (
      await guest.request.get(origin + "/robots.txt")
    ).text();
    assert.match(robots, /Disallow: \//);
    const map = await guest.request.get(origin + "/sitemap.xml");
    assert.equal(map.status(), 200);
    assert.ok(!(await map.text()).includes("<loc>"));
    audit.reviewIndexing =
      "Private rehearsal blocks crawlers and publishes no sitemap entries";
    await fs.writeFile(
      path.join(out, "browsers.json"),
      JSON.stringify(audit, null, 2) + "\n",
    );
  } finally {
    await browser.close();
  }
  for (const [name, engine, opts, device] of [
    ["Chrome", chromium, { channel: "chrome" }, {}],
    ["Edge", chromium, { channel: "msedge" }, {}],
    ["Firefox", firefox, {}, {}],
    ["iPhone 13 emulation (WebKit)", webkit, {}, devices["iPhone 13"]],
    [
      "Android Pixel 5 emulation (Chrome)",
      chromium,
      { channel: "chrome" },
      devices["Pixel 5"],
    ],
  ])
    audit.browsers.push(await guestJourney(engine, opts, device, name));
  await fs.writeFile(
    path.join(out, "browsers.json"),
    JSON.stringify(audit, null, 2) + "\n",
  );
  const issues = audit.screens.filter((v) => v.axe.length || v.overflow);
  assert.deepEqual(issues, [], "Accessibility and reflow findings");
  console.log(
    audit.screens.length +
      " screen/width checks and " +
      audit.browsers.length +
      " browser journeys passed.",
  );
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
