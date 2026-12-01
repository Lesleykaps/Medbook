// Local fictional clinic only. Run with --before on the UX-3 build.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium, firefox, webkit, devices } = require(
  process.env.MEDBOOK_AUDIT_PLAYWRIGHT ||
    path.resolve(".medbook/browser-tools/node_modules/playwright-core"),
);
const origin = "http://localhost:3476";
const folder = path.join(__dirname, "reception");
const fixtures = JSON.parse(
  fs.readFileSync(".medbook/design-review/fictional-accounts.json", "utf8"),
);
const group = fixtures.clinics.find(
  (c) => c.slug === "borrowdale-dental-practice",
);
async function pageFor(browser, options = {}) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    locale: "en-GB",
    timezoneId: "Africa/Harare",
    reducedMotion: "reduce",
    ...options,
  });
  await context.route("**/*", (r) =>
    new URL(r.request().url()).origin === origin ? r.continue() : r.abort(),
  );
  return context.newPage();
}
async function open(p, url) {
  await p.goto(origin + url, { waitUntil: "networkidle" });
}
async function signIn(p, role, previous = false, destination = "") {
  const desk = previous
    ? null
    : JSON.parse(
        fs.readFileSync(
          ".medbook/design-review/reception-accounts.json",
          "utf8",
        ),
      );
  const a = previous
    ? {
        ...group.accounts.find((x) => x.role === role),
        password: fixtures.password,
      }
    : {
        ...desk.accounts.find((x) => x.role === role),
        password: desk.password,
      };
  await open(p, destination ? "/access?next=" + encodeURIComponent(destination) : "/access");
  await p.getByRole("textbox", { name: "Email address" }).fill(a.email);
  await p.getByLabel("Password", { exact: true }).fill(a.password);
  await p.getByRole("button", { name: "Sign in", exact: true }).click();
  await p.waitForURL((u) => u.pathname !== "/access");
  if (destination) assert.equal(new URL(p.url()).pathname, destination);
}
async function screenshot(p, name, width) {
  await p.setViewportSize({ width, height: width >= 1000 ? 900 : 844 });
  await p.evaluate(() => document.fonts.ready);
  await p.screenshot({
    path: path.join(folder, name + "-" + width + ".png"),
    fullPage: true,
    animations: "disabled",
  });
}
const report = { checks: [], screens: {}, sample: {} };
async function visual(p, name, widths = [390, 1440]) {
  for (const width of widths) {
    await p.setViewportSize({ width, height: width === 1440 ? 900 : 844 });
    await p.evaluate(() => document.fonts.ready);
    if (width === 390 || width === 1440) await screenshot(p, name, width);
    if (!(await p.evaluate(() => !!window.axe)))
      await p.addScriptTag({ path: require.resolve("axe-core/axe.min.js") });
    const data = await p.evaluate(async () => ({
      overflow: document.documentElement.scrollWidth - innerWidth,
      violations: (
        await axe.run(document, {
          runOnly: {
            type: "tag",
            values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"],
          },
        })
      ).violations.map((v) => ({
        id: v.id,
        nodes: v.nodes.map((n) => n.target),
      })),
      small: [
        ...document.querySelectorAll(
          "main button,main a[href],main select,main input:not([type=hidden])",
        ),
      ]
        .filter(
          (el) =>
            el.getBoundingClientRect().width &&
            el.getBoundingClientRect().height,
        )
        .filter((el) =>
          [el, ...(el.labels || [])].every((x) => {
            const r = x.getBoundingClientRect();
            return Math.round(r.width) < 44 || Math.round(r.height) < 44;
          }),
        )
        .map((el) => el.name || el.textContent.trim().slice(0, 40)),
    }));
    report.screens[name + "-" + width] = data;
  }
  await p.setViewportSize({ width: 390, height: 844 });
}
async function book(p, capture = false) {
  await open(p, "/reception/new");
  await p.getByLabel("Find a patient").fill("Tawanda");
  await p.getByRole("button", { name: "Search", exact: true }).click();
  await p.getByRole("button", { name: /Tawanda Moyo/ }).click();
  const evening = p.getByRole("radio", { name: "18:00", exact: true });
  const choice =
    !capture && (await evening.count())
      ? evening
      : p.locator('[name="slot"]').first();
  await choice.check();
  if (capture) await visual(p, "new-appointment", [320, 390, 768, 1440]);
  await p.getByRole("button", { name: "Review appointment" }).click();
  await p.getByRole("heading", { name: "Review appointment" }).waitFor();
  if (capture) await visual(p, "booking-review");
  await p.getByRole("button", { name: "Confirm booking" }).click();
  await p.waitForURL((u) => u.pathname.startsWith("/reception/visits/"));
  await p.getByText("Appointment booked.", { exact: true }).waitFor();
  return new URL(p.url()).pathname.split("/").at(-1);
}
async function shared(b, ref, state, capture = false) {
  for (const role of ["patient", "doctor", "admin"]) {
    const page = await pageFor(b);
    try {
      await signIn(page, role);
      await open(
        page,
        role === "patient"
          ? "/appointments/" + ref
          : (role === "doctor" ? "/doctor/schedule" : "/admin/appointments") +
              "?ref=" +
              ref,
      );
      const detail = page.locator(
        role === "patient" ? "article.pf-record" : "#appointment-details",
      );
      await detail.getByText(state, { exact: true }).first().waitFor();
      const expected =
        ref === report.sample.ready
          ? report.sample.readyAt
          : report.sample.movedTo;
      const [date, time] = expected.split(" · ");
      const label = await detail.innerText();
      assert.ok(label.includes(time), role + " diary time");
      if (role === "patient") {
        const stamp = await detail
          .locator("time")
          .first()
          .getAttribute("datetime");
        assert.equal(
          new Intl.DateTimeFormat("en-GB", {
            timeZone: "Africa/Harare",
            day: "2-digit",
            month: "short",
            year: "numeric",
          }).format(new Date(stamp)),
          date,
        );
      } else assert.ok(label.includes(date), role + " diary date");
      assert.ok(label.includes(ref));
      assert.ok((await detail.innerText()).includes("US$35"));
      assert.ok((await detail.innerText()).includes("Due at clinic"));
      if (role !== "patient") {
        assert.ok((await detail.innerText()).includes("Rudo Nyoni"));
      }
      if (capture)
        await detail.screenshot({
          path: path.join(folder, "checked-in-" + role + "-390.png"),
        });
    } finally {
      await page.context().close();
    }
  }
}
async function rehearsal(b, p) {
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await signIn(p, "receptionist");
  await p.getByRole("heading", { name: "Daily queue" }).waitFor();
  const priorPath = path.join(folder, "verification.json");
  const prior = fs.existsSync(priorPath)
    ? JSON.parse(fs.readFileSync(priorPath))
    : null;
  if (prior?.sample?.reference && !prior.sample.ready) {
    await open(p, "/reception/visits/" + prior.sample.reference);
    const cancel = p.getByRole("button", {
      name: "Cancel appointment",
      exact: true,
    });
    if (await cancel.count()) {
      await cancel.click();
      await p.getByLabel("Reason").selectOption("entry_correction");
      await p.getByRole("button", { name: "Confirm cancellation" }).click();
      await p.getByText("Cancelled", { exact: true }).waitFor();
    }
  }
  await open(p, "/reception/messages");
  await p.getByRole("heading", { name: "Message follow-up" }).waitFor();
  await visual(p, "message-follow-up");
  const messageReference = JSON.parse(
    fs.readFileSync(".medbook/design-review/reception-accounts.json", "utf8"),
  ).messageExamples[0];
  const escalationRow = p
    .locator(".desk-outbox li")
    .filter({ hasText: messageReference });
  const escalate = escalationRow.getByRole("button", {
    name: "Escalate to clinic admin",
  });
  if (await escalate.count()) {
    await escalate.click();
    await escalationRow
      .getByText("With clinic admin", { exact: true })
      .waitFor();
  }
  const admin = await pageFor(b);
  try {
    await signIn(admin, "admin");
    await open(admin, "/admin/reminders");
    await admin.getByLabel("2 hours before").check();
    await admin.getByRole("button", { name: "Save timing" }).click();
    await admin.getByText("Reminder timing saved.").waitFor();
    await visual(admin, "reminder-timing");
    const follow = admin
      .getByRole("button", { name: "Mark followed up" })
      .first();
    if (await follow.count()) {
      await follow.click();
      await admin
        .getByText(/Followed up/)
        .first()
        .waitFor();
    }
    await open(p, "/reception/messages");
    await p.getByText("Followed up", { exact: true }).first().waitFor();
    report.checks.push(
      "The clinic admin enabled two-hour reminders and the reception queue showed the resolution of a fictional delivery escalation.",
    );
  } finally {
    await admin.context().close();
  }
  const ref = await book(p, true);
  report.sample.reference = ref;
  const deskTime = () =>
    p
      .locator(".desk-facts div")
      .filter({ has: p.getByText("Time", { exact: true }) })
      .locator("dd")
      .innerText();
  report.sample.bookedAt = await deskTime();
  await visual(p, "appointment", [320, 390, 768, 1440]);
  await p.getByRole("button", { name: "Reschedule", exact: true }).click();
  await p.locator('[name="slot"]').last().check();
  await p.getByLabel("Reason").selectOption("patient_request");
  await p.getByRole("button", { name: "Confirm new time" }).click();
  await p.getByText("Appointment updated.").waitFor();
  report.sample.movedTo = await deskTime();
  await shared(b, ref, "Confirmed");
  report.checks.push(
    "A named receptionist entered a phone booking and moved it. Three independently signed-in accounts read the same reference and US$35 due at clinic.",
  );
  await p.getByRole("button", { name: "Check in patient" }).click();
  await p.getByRole("button", { name: "Confirm check-in" }).click();
  await p.getByText("Checked in", { exact: true }).waitFor();
  await open(p, "/reception");
  await p
    .locator("#waiting")
    .getByRole("link", { name: /Tawanda Moyo/ })
    .first()
    .waitFor();
  await visual(p, "daily-queue", [320, 390, 768, 1440]);
  await shared(b, ref, "Checked in", true);
  report.checks.push(
    "Checked in reached Waiting and the patient, practitioner and admin receipts.",
  );
  await open(p, "/reception/visits/" + ref);
  await p.getByRole("button", { name: "Complete visit" }).click();
  await p.getByRole("button", { name: "Confirm completion" }).click();
  await p.getByText("Completed", { exact: true }).waitFor();
  await shared(b, ref, "Completed");
  await open(p, "/reception");
  await p
    .locator("#finished")
    .getByRole("link", { name: /Tawanda Moyo/ })
    .first()
    .waitFor();
  report.checks.push(
    "Completion moved the visit to Finished and preserved the unpaid clinic fee.",
  );
  for (const path of [
    "/admin/reminders",
    "/admin/appointments",
    "/doctor/schedule",
    "/account/privacy",
  ]) {
    await open(p, path);
    assert.equal(new URL(p.url()).pathname, "/reception");
  }
  const ready = await book(p);
  report.sample.ready = ready;
  report.sample.readyAt = await deskTime();
  await shared(b, ready, "Confirmed");
  for (const [name, engine, options] of [
    ["Firefox", firefox, {}],
    ["iPhone WebKit", webkit, devices["iPhone 13"]],
  ]) {
    const browser = await engine.launch();
    try {
      const t = await pageFor(browser, options);
      await signIn(t, "receptionist");
      await open(t, "/reception/visits/" + ready);
      await t.getByRole("heading", { name: "Tawanda Moyo" }).waitFor();
      await t.getByRole("button", { name: "Check in patient" }).waitFor();
      report.checks.push(
        name + " opened the protected receipt with the expected actions.",
      );
    } finally {
      await browser.close();
    }
  }
  report.checks.push(
    "A second confirmed appointment remains available to the reviewer in the shared clinic diary.",
  );
  assert.deepEqual(errors, []);
  for (const [id, m] of Object.entries(report.screens)) {
    assert.equal(m.overflow, 0, id + " overflow");
    assert.deepEqual(m.violations, [], id + " axe");
    if (!id.endsWith("1440"))
      assert.deepEqual(m.small, [], id + " small controls");
  }
}
async function handoff(b, p) {
  const file = path.join(folder, "verification.json");
  Object.assign(report, JSON.parse(fs.readFileSync(file, "utf8")));
  await signIn(p, "receptionist", false, "/reception/visits/" + report.sample.ready);
  const when = () =>
    p
      .locator(".desk-facts div")
      .filter({ has: p.getByText("Time", { exact: true }) })
      .locator("dd")
      .innerText();
  if (
    !(await when()).includes("18:00") &&
    (await p.getByRole("button", { name: "Reschedule", exact: true }).count())
  ) {
    await p.getByRole("button", { name: "Reschedule", exact: true }).click();
    const later = p.getByRole("radio", { name: "18:00", exact: true });
    if (await later.count()) {
      await later.check();
      await p.getByLabel("Reason").selectOption("clinic_schedule");
      await p.getByRole("button", { name: "Confirm new time" }).click();
      await p.getByText("Appointment updated.").waitFor();
    }
  }
  report.sample.readyAt = await when();
  await shared(b, report.sample.reference, "Completed");
  await shared(b, report.sample.ready, "Confirmed");
  const check =
    "The appointment date and CAT time agreed in all four accounts for both the completed rehearsal and the confirmed handoff.";
  if (!report.checks.includes(check)) report.checks.push(check);
  fs.writeFileSync(file, JSON.stringify(report, null, 2) + "\n");
}
async function keyboardReview(p) {
  await signIn(p, "receptionist");
  await open(p, "/reception/new");
  const field = p.getByLabel("Find a patient");
  await field.focus();
  await p.keyboard.type("Tawanda");
  await p.keyboard.press("Enter");
  const choose = p.getByRole("button", { name: /Tawanda Moyo/ });
  await choose.focus();
  await p.keyboard.press("Enter");
  const first = p.locator('[name="slot"]').first();
  await first.focus();
  await p.keyboard.press("Space");
  assert.ok(await first.isChecked());
  await p.getByRole("button", { name: "Review appointment" }).focus();
  await p.keyboard.press("Enter");
  await p.getByRole("heading", { name: "Review appointment" }).waitFor();
  await p.waitForFunction(
    () => document.activeElement?.textContent === "Review appointment",
  );
  await p.keyboard.press("Tab");
  assert.equal(
    await p.evaluate(() => document.activeElement?.textContent),
    "Confirm booking",
  );
  await p.keyboard.press("Tab");
  await p.keyboard.press("Enter");
  await p.getByLabel("Available date").waitFor();
  assert.ok(await first.isChecked());
  fs.writeFileSync(
    path.join(folder, "keyboard.json"),
    JSON.stringify(
      {
        passed: true,
        checks: [
          "Patient lookup submitted with Enter",
          "Patient matched using the keyboard",
          "Native slot selected with Space",
          "Review received heading focus",
          "Tab reached Confirm then Edit",
          "Editing preserved the selected slot",
        ],
      },
      null,
      2,
    ) + "\n",
  );
}
async function performanceRun(b) {
  const rows = [];
  for (const route of ["/reception", "/reception/new", "/reception/messages"]) {
    for (let i = 0; i < 3; i++) {
      const p = await pageFor(b);
      try {
        await signIn(p, "receptionist");
        await p.waitForLoadState("networkidle");
        await p.goto("about:blank");
        const c = await p.context().newCDPSession(p);
        await c.send("Network.enable");
        await c.send("Network.setCacheDisabled", { cacheDisabled: true });
        await c.send("Network.emulateNetworkConditions", {
          offline: false,
          latency: 150,
          downloadThroughput: 200000,
          uploadThroughput: 93750,
        });
        await c.send("Emulation.setCPUThrottlingRate", { rate: 4 });
        await p.addInitScript(() => {
          window.lab = { lcp: null, cls: 0 };
          new PerformanceObserver((l) => {
            for (const e of l.getEntries()) window.lab.lcp = e.startTime;
          }).observe({ type: "largest-contentful-paint", buffered: true });
          new PerformanceObserver((l) => {
            for (const e of l.getEntries())
              if (!e.hadRecentInput) window.lab.cls += e.value;
          }).observe({ type: "layout-shift", buffered: true });
        });
        const sizes = [];
        p.on("response", (r) => {
          if (new URL(r.url()).pathname.endsWith(".js"))
            sizes.push(
              r
                .body()
                .then((buff) => require("node:zlib").gzipSync(buff).length),
            );
        });
        await open(p, route);
        rows.push({
          route,
          ...(await p.evaluate(() => window.lab)),
          gzipJs: (await Promise.all(sizes)).reduce((a, v) => a + v, 0),
        });
      } finally {
        await p.context().close();
      }
    }
  }
  fs.writeFileSync(
    path.join(folder, "performance.json"),
    JSON.stringify(rows, null, 2) + "\n",
  );
}
async function main() {
  fs.mkdirSync(folder, { recursive: true });
  const b = await chromium.launch({ channel: "chrome" });
  try {
    const p = await pageFor(b);
    if (process.argv.includes("--before")) {
      await signIn(p, "admin", true);
      await open(p, "/admin/appointments");
      for (const width of [390, 1440])
        await screenshot(p, "before-register", width);
      const response = await p.request.get(origin + "/reception", {
        headers: { "user-agent": "Twitterbot/1.0" },
      });
      console.log("Previous reception route", response.status());
    } else if (process.argv.includes("--handoff")) {
      await handoff(b, p);
    } else if (process.argv.includes("--keyboard")) {
      await keyboardReview(p);
    } else if (process.argv.includes("--performance")) {
      await performanceRun(b);
    } else {
      try {
        await rehearsal(b, p);
      } finally {
        fs.writeFileSync(
          path.join(folder, "verification.json"),
          JSON.stringify(report, null, 2) + "\n",
        );
      }
    }
  } finally {
    await b.close();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
