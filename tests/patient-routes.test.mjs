// Run with npm run test:discovery after an optimized local build.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import test from "node:test";
import next from "next";
const require = createRequire(import.meta.url);
const { closePool, transaction } = require("../lib/booking/database.ts");
const { provisionClinic } = require("../lib/booking/provision.ts");
const { issueIdentityLink } = require("../lib/booking/identity-mail.ts");
test("a named patient verifies an enrolled email and recovers access without losing a booking deep link", async (t) => {
  assert.equal(process.env.MEDBOOK_TEST_DISCOVERY, "isolated");
  assert.equal(new URL(process.env.DATABASE_URL).hostname, "127.0.0.1");
  process.env.MEDBOOK_LOCAL_PREVIEW = "0";
  process.env.MEDBOOK_PATIENT_VERIFICATION = "required";
  process.env.MEDBOOK_ACCOUNT_MAIL = "";
  const ws = randomUUID(),
    config = JSON.parse(
      await readFile(
        new URL("../scripts/pilot-clinic.example.json", import.meta.url),
        "utf8",
      ),
    );
  config.workspace = ws;
  config.members = config.members.map((m) => ({
    ...m,
    email: m.id + "." + ws + "@example.test",
  }));
  const invite = (await transaction((c) => provisionClinic(c, config))).find(
    (m) => m.role === "patient",
  );
  const actor = {
    workspace: ws,
    account: "patient",
    role: "patient",
    name: "Test patient",
    demo: false,
  };
  const app = next({ dev: false });
  await app.prepare();
  const server = createServer(app.getRequestHandler());
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => {
    await new Promise((done) => server.close(done));
    await app.close();
    await closePool();
  });
  const origin = "http://127.0.0.1:" + server.address().port;
  const get = (path, cookie) =>
    fetch(origin + path, {
      redirect: "manual",
      headers: {
        "user-agent": "Twitterbot/1.0",
        ...(cookie ? { cookie } : {}),
      },
    });
  const post = (values, cookie) =>
    fetch(origin + "/access/session", {
      method: "POST",
      redirect: "manual",
      headers: { origin, ...(cookie ? { cookie } : {}) },
      body: new URLSearchParams(values),
    });
  const nextPath = "/doctors/" + config.doctor.slug + "/book?city=Harare",
    password = "Fictional password " + randomUUID();
  const activated = await post({
    mode: "activate",
    invite: invite.code,
    password,
    next: nextPath,
  });
  assert.equal(activated.status, 303);
  const cookie = activated.headers.get("set-cookie").split(";")[0];
  const gated = await get(nextPath, cookie);
  assert.equal(gated.status, 307);
  const gate = new URL(gated.headers.get("location"), origin);
  assert.equal(gate.pathname, "/account/verify");
  assert.equal(gate.searchParams.get("next"), nextPath);
  const guestPrompt = await (await get(gate.pathname + gate.search)).text();
  assert.ok(guestPrompt.includes("Verification code"));
  assert.ok(!guestPrompt.includes(invite.email));
  const link = await issueIdentityLink("verify", invite.email, actor);
  const verified = await post({
    mode: "verify-contact",
    code: link.code,
    next: nextPath,
  });
  assert.equal(verified.status, 303);
  const back = new URL(verified.headers.get("location"), origin);
  assert.equal(back.pathname, "/access");
  assert.equal(back.searchParams.get("next"), nextPath);
  const checkout = await get(nextPath, cookie);
  assert.equal(checkout.status, 200);
  assert.match(await checkout.text(), /Book an appointment/);
  assert.match(checkout.headers.get("cache-control"), /no-store/);
  const reset = await issueIdentityLink("reset", invite.email);
  const newPassword = "New " + password;
  const changed = await post({
    mode: "reset",
    code: reset.code,
    password: newPassword,
    next: nextPath,
  });
  assert.equal(
    new URL(changed.headers.get("location"), origin).searchParams.get("reset"),
    "1",
  );
  const expired = await get("/patient", cookie);
  assert.equal(expired.status, 307);
  assert.equal(
    new URL(expired.headers.get("location"), origin).pathname,
    "/access",
  );
  const signed = await post({
    mode: "login",
    email: invite.email,
    password: newPassword,
    next: nextPath,
  });
  assert.equal(signed.headers.get("location"), nextPath);
});
