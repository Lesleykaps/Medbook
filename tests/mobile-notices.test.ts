import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { Pool } from "pg";
import { transaction, closePool } from "../lib/booking/database";
import { withClinicSession } from "../lib/booking/clinic-database";
import { newSession } from "../lib/booking/identity";
import { actorFor, slotsFor, book } from "../lib/booking/store";
import {
  channelConsent,
  channelPermissions,
} from "../lib/booking/channel-preferences";
import { savePreferences } from "../lib/booking/patient-account";
import { runBookingJobs } from "../scripts/booking-worker.mjs";
import { mobileConfig } from "../lib/booking/mobile-provider.mjs";
import { runMobileDeliveries } from "../scripts/mobile-delivery.mjs";
import { registrationClinic } from "./fixtures/registration-clinic";
after(closePool);
test("consented transactional mobile delivery is tenant-limited, capped, pollable and never blindly repeated", async (t) => {
  const clinic = await registrationClinic(
    "Fictional Messaging Practice",
    "Dr Fictional",
  );
  const south = await registrationClinic(
    "Fictional Other Practice",
    "Dr Other",
  );
  const oldConsent = process.env.MEDBOOK_CHANNEL_CONSENT,
    oldWs = process.env.MEDBOOK_MOBILE_WORKSPACE;
  process.env.MEDBOOK_CHANNEL_CONSENT = "approved";
  process.env.MEDBOOK_MOBILE_WORKSPACE = clinic.workspace;
  t.after(() => {
    if (oldWs === undefined) delete process.env.MEDBOOK_MOBILE_WORKSPACE;
    else process.env.MEDBOOK_MOBILE_WORKSPACE = oldWs;
    if (oldConsent === undefined) delete process.env.MEDBOOK_CHANNEL_CONSENT;
    else process.env.MEDBOOK_CHANNEL_CONSENT = oldConsent;
  });
  const login = async (ws: string, id: string, role: "patient" | "admin") => {
    const { token } = await transaction((c) =>
      newSession(c, { workspace_id: ws, account_id: id, role }),
    );
    const actor = (await actorFor(token))!;
    return {
      actor,
      run: <T>(fn: () => Promise<T>) => withClinicSession(token, fn),
    };
  };
  const p = await login(clinic.workspace, "patient", "patient"),
    staff = await login(clinic.workspace, "coordinator", "admin"),
    outsider = await login(south.workspace, "coordinator", "admin");
  const phone = "+263770000000";
  await p.run(() =>
    savePreferences(p.actor, {
      phone,
      language: "English",
      email: false,
      revision: 0,
    }),
  );
  await p.run(() => channelConsent(p.actor, p.actor.account, "sms", "request"));
  await assert.rejects(
    p.run(() =>
      channelConsent(p.actor, p.actor.account, "sms", "confirm", phone),
    ),
  );
  await assert.rejects(
    outsider.run(() =>
      channelConsent(outsider.actor, p.actor.account, "sms", "confirm", phone),
    ),
  );
  await assert.rejects(
    staff.run(() =>
      channelConsent(
        staff.actor,
        p.actor.account,
        "sms",
        "confirm",
        "+263770000001",
      ),
    ),
  );
  for (const chan of ["sms", "whatsapp"]) {
    await p.run(() => channelConsent(p.actor, "patient", chan, "request"));
    await staff.run(() =>
      channelConsent(staff.actor, "patient", chan, "confirm", phone),
    );
  }
  const slot = (await p.run(() => slotsFor(p.actor, "clinician"))).find(
    (s) => s.state === "open",
  )!;
  await p.run(() => book(p.actor, slot.id, "selected-doctor"));
  const worker = new Pool({
    connectionString: process.env.MEDBOOK_WORKER_DATABASE_URL,
  });
  t.after(() => worker.end());
  const fakeId = (prefix: string) => prefix + "a".repeat(32);
  const env = {
    MEDBOOK_MOBILE_WORKSPACE: clinic.workspace,
    MEDBOOK_MOBILE_MONTHLY_LIMIT: "1",
    MEDBOOK_MOBILE_DELIVERY: "twilio",
    TWILIO_ACCOUNT_SID: fakeId("AC"),
    TWILIO_AUTH_TOKEN: "a".repeat(32),
    TWILIO_MESSAGING_SERVICE_SID: fakeId("MG"),
    MEDBOOK_SMS_TEMPLATE_SID: fakeId("HX"),
    MEDBOOK_WHATSAPP_TEMPLATE_SID: fakeId("HX"),
  };
  assert.equal(
    mobileConfig({ ...env, MEDBOOK_MOBILE_MONTHLY_LIMIT: "0" }),
    null,
  );
  let posts = 0,
    polls = 0;
  const localProvider: typeof fetch = async (_url, init = {}) => {
    if (init.method === "POST") {
      posts++;
      const fields = new URLSearchParams(String(init.body));
      assert.deepEqual([...fields.keys()].sort(), [
        "ContentSid",
        "MessagingServiceSid",
        "To",
      ]);
      assert.equal(fields.get("To"), phone);
    } else polls++;
    return Response.json({
      sid: fakeId("SM"),
      status: init.method === "POST" ? "queued" : "delivered",
    });
  };
  await runBookingJobs(worker, {
    env: { NODE_ENV: "test" },
    workspace: clinic.workspace,
  });
  await runMobileDeliveries(worker, env, localProvider, south.workspace);
  assert.equal(posts, 0);
  await Promise.all([
    runMobileDeliveries(worker, env, localProvider),
    runMobileDeliveries(worker, env, localProvider),
  ]);
  assert.equal(posts, 1);
  await transaction((c) =>
    c.query(
      "UPDATE mobile_deliveries SET checked_at=now()-interval '6 minutes' WHERE workspace_id=$1",
      [clinic.workspace],
    ),
  );
  await runMobileDeliveries(worker, env, localProvider);
  assert.equal(polls, 1);
  assert.equal(
    (
      await worker.query(
        "SELECT state FROM mobile_deliveries WHERE workspace_id=$1",
        [clinic.workspace],
      )
    ).rows[0].state,
    "delivered",
  );
  const larger = { ...env, MEDBOOK_MOBILE_MONTHLY_LIMIT: "2" };
  let ambiguous = 0;
  const interrupted = async () => {
    ambiguous++;
    throw Error("synthetic timeout");
  };
  await runMobileDeliveries(worker, larger, interrupted);
  await runMobileDeliveries(worker, larger, interrupted);
  assert.equal(ambiguous, 1);
  await p.run(() => channelConsent(p.actor, "patient", "marketing", "request"));
  await p.run(() =>
    channelConsent(p.actor, "patient", "marketing", "withdraw"),
  );
  await p.run(() =>
    savePreferences(p.actor, {
      phone: "+263770000001",
      language: "English",
      email: false,
      revision: 1,
    }),
  );
  assert.ok(
    (await p.run(() => channelPermissions(p.actor))).every(
      (c) => c.state === "withdrawn",
    ),
  );
});
