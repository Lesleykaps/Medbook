import assert from "node:assert/strict";
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { closePool, db, poolFor, transaction } from "../lib/booking/database";
import { provisionClinic } from "../lib/booking/provision";
import {
  assistedBooking,
  deskAction,
  deskVisits,
  findDeskBookingReference,
  findReceptionPatients,
  receptionServices,
  receptionTimes,
} from "../lib/booking/reception";
import {
  deskMessages,
  clinicEscalations,
  finishEscalation,
  followUpNotice,
  reminderSettings,
  saveReminderSettings,
} from "../lib/booking/reception-messages";
import { visitsFor } from "../lib/booking/store";
import { runBookingJobs } from "../scripts/booking-worker.mjs";
import type { Actor } from "../lib/booking/types";
import type { AssistedInput } from "../lib/booking/reception-types";
import roster from "../scripts/pilot-clinic.example.json";
after(closePool);
async function setup() {
  const workspace = randomUUID(),
    clerk: Actor = {
      workspace,
      account: "desk",
      role: "receptionist",
      name: "Test desk",
      demo: false,
    },
    patient: Actor = { ...clerk, role: "patient", account: "patient" },
    doctor: Actor = { ...clerk, role: "doctor", account: "clinician" },
    admin: Actor = { ...clerk, role: "admin", account: "coordinator" };
  const members = [
    ...roster.members,
    { id: "desk", role: "receptionist", name: "Test desk", email: "" },
  ].map((m) => ({ ...m, email: m.id + workspace + "@example.test" }));
  await transaction((c) =>
    provisionClinic(c, { ...roster, workspace, members }),
  );
  const [service] = await receptionServices(clerk);
  const times = (await receptionTimes(clerk, service.slug)).filter(
    (t) => Date.parse(t.at) > Date.now() + 3 * 86400000,
  );
  assert.ok(times.length > 2);
  const input: AssistedInput = {
    key: randomUUID(),
    slot: times[0].id,
    service: service.slug,
    fee: service.fee,
    source: "phone",
    email: false,
    patient: "patient",
    name: "",
    phone: "",
    distinct: false,
  };
  return { workspace, clerk, patient, doctor, admin, input, times };
}
test("a receptionist enters one durable booking with a recorded source, safely moves it, then cancels it in all four views", async () => {
  const { workspace, clerk, patient, doctor, admin, input, times } =
    await setup();
  const [ref, again] = await Promise.all([
    assistedBooking(clerk, input),
    assistedBooking(clerk, input),
  ]);
  assert.equal(again, ref);
  await assert.rejects(
    assistedBooking(clerk, { ...input, key: randomUUID() }),
    /already booked/,
  );
  await assert.rejects(
    assistedBooking(patient, { ...input, key: randomUUID() }),
    /Reception access/,
  );
  assert.equal(
    (await deskVisits(clerk, { reference: ref }))[0].source,
    "phone",
  );
  assert.deepEqual(await findDeskBookingReference(clerk, `  ${ref.toLowerCase()}  `), {
    status: "found",
    reference: ref,
  });
  assert.deepEqual(await findDeskBookingReference(clerk, ref.slice(0, -1)), {
    status: "invalid",
  });
  await assert.rejects(findDeskBookingReference(patient, ref), /Reception access/);
  const audit = await db().query(
    "SELECT entered_by,email_allowed,consent_version FROM assisted_bookings WHERE workspace_id=$1 AND reference=$2",
    [workspace, ref],
  );
  assert.deepEqual(audit.rows[0], {
    entered_by: "desk",
    email_allowed: false,
    consent_version: "appointment-updates-v1",
  });
  const occupied = await assistedBooking(clerk, {
    ...input,
    key: randomUUID(),
    slot: times[1].id,
  });
  await assert.rejects(
    deskAction(
      clerk,
      ref,
      1,
      "move",
      randomUUID(),
      times[1].id,
      "patient_request",
    ),
    /reserved/,
  );
  assert.equal(
    (await deskVisits(clerk, { reference: ref }))[0].starts_at,
    times[0].at,
  );
  const moveKey = randomUUID();
  for (let i = 0; i < 2; i++)
    await deskAction(
      clerk,
      ref,
      1,
      "move",
      moveKey,
      times[2].id,
      "clinic_schedule",
    );
  for (const actor of [patient, doctor, admin]) {
    const [v] = await visitsFor(actor, ref);
    assert.equal(v.starts_at, times[2].at);
    assert.equal(v.payment, "due");
    assert.equal(v.booking_source, "phone");
  }
  await assert.rejects(
    deskAction(clerk, ref, 1, "cancel", randomUUID(), "", "patient_request"),
    /cancelled/,
  );
  const cancelKey = randomUUID();
  await deskAction(clerk, ref, 2, "cancel", cancelKey, "", "patient_request");
  assert.equal(
    await deskAction(clerk, ref, 2, "cancel", cancelKey, "", "patient_request"),
    ref,
  );
  const reasons = await db().query(
    "SELECT reason FROM reception_change_reasons WHERE workspace_id=$1 AND reference=$2 ORDER BY revision",
    [workspace, ref],
  );
  assert.deepEqual(
    reasons.rows.map((r) => r.reason),
    ["clinic_schedule", "patient_request"],
  );
  for (const actor of [patient, doctor, admin]) {
    const [v] = await visitsFor(actor, ref);
    assert.equal(v.status, "cancelled");
    assert.equal(v.payment, "void");
  }
  assert.equal(
    (await deskVisits(clerk, { reference: occupied }))[0].status,
    "confirmed",
  );
});

test("a new practice immediately offers its remaining same-day hours for walk-ins", async () => {
  const workspace = randomUUID();
  const times = Array.from(
    { length: 48 },
    (_, i) =>
      String(Math.floor(i / 2)).padStart(2, "0") + ":" + (i % 2 ? "30" : "00"),
  );
  const members = roster.members.map((m) => ({
    ...m,
    email: m.id + workspace + "@example.test",
  }));
  await transaction((c) =>
    provisionClinic(c, {
      ...roster,
      workspace,
      members,
      doctor: { ...roster.doctor, times, weekdays: [1, 2, 3, 4, 5, 6, 7] },
    }),
  );
  const result = await db().query(
    `WITH clock AS (SELECT (now() AT TIME ZONE 'Africa/Harare')::date AS today)
 SELECT (SELECT count(*) FROM unnest($2::time[]) t WHERE (today+t) AT TIME ZONE 'Africa/Harare' > now()) AS expected,
 (SELECT count(*) FROM schedule_slots WHERE workspace_id=$1 AND published AND starts_at>now() AND (starts_at AT TIME ZONE 'Africa/Harare')::date=today) AS actual FROM clock`,
    [workspace, times],
  );
  assert.equal(result.rows[0].actual, result.rows[0].expected);
});
test("a different facility in the same workspace and a revoked desk assignment lose access at read and write time", async () => {
  const { clerk, workspace, input, times } = await setup();
  const ref = await assistedBooking(clerk, input);
  await db().query(
    "INSERT INTO clinics VALUES($1,'other','Other facility','Mutare')",
    [workspace],
  );
  await db().query(
    "UPDATE reception_assignments SET clinic_id='other' WHERE workspace_id=$1 AND account_id='desk'",
    [workspace],
  );
  await assert.rejects(
    db().query(
      "UPDATE assisted_bookings SET source='walk_in' WHERE workspace_id=$1 AND reference=$2",
      [workspace, ref],
    ),
    (error: unknown) => (error as { code?: string }).code === "42501",
  );
  assert.equal((await deskVisits(clerk, { reference: ref })).length, 0);
  assert.deepEqual(await findDeskBookingReference(clerk, ref), { status: "not-found" });
  assert.deepEqual(await findReceptionPatients(clerk, "patient"), []);
  assert.deepEqual(await receptionServices(clerk), []);
  await assert.rejects(assistedBooking(clerk, input), /outside/);
  await assert.rejects(
    assistedBooking(clerk, { ...input, key: randomUUID(), slot: times[1].id }),
    /at your clinic/,
  );
  await assert.rejects(
    deskAction(
      clerk,
      ref,
      1,
      "move",
      randomUUID(),
      times[1].id,
      "patient_request",
    ),
    /confirmed upcoming/,
  );
  await assert.rejects(
    deskAction(clerk, ref, 1, "cancel", randomUUID(), "", "patient_request"),
    /cannot be cancelled/,
  );
  await assert.rejects(
    deskAction(clerk, ref, 1, "check_in", randomUUID()),
    /outside/,
  );
  await db().query("DELETE FROM reception_assignments WHERE workspace_id=$1", [
    workspace,
  ]);
  assert.deepEqual(await findDeskBookingReference(clerk, ref), { status: "not-found" });
  await assert.rejects(assistedBooking(clerk, input), /access is unavailable/);
});
test("walk-in contacts are atomic, detect likely duplicates, and respect the clinic’s authorized intake channels", async () => {
  const { workspace, clerk, input, times } = await setup();
  const draft = {
    ...input,
    patient: "",
    name: "Fictional Guest",
    phone: "0770007244",
    source: "walk_in" as const,
  };
  const [first, second] = await Promise.allSettled([
    assistedBooking(clerk, draft),
    assistedBooking(clerk, { ...draft, slot: times[1].id, key: randomUUID() }),
  ]);
  assert.equal(
    [first, second].filter((r) => r.status === "fulfilled").length,
    1,
  );
  assert.equal((await findReceptionPatients(clerk, "+263770007244")).length, 1);
  await assert.rejects(
    assistedBooking(clerk, {
      ...draft,
      slot: times[2].id,
      phone: "0770007288",
      key: randomUUID(),
    }),
    /same name/,
  );
  await assistedBooking(clerk, {
    ...draft,
    slot: times[2].id,
    phone: "0770007288",
    distinct: true,
    key: randomUUID(),
  });
  assert.equal(
    (await findReceptionPatients(clerk, "Fictional Guest")).length,
    2,
  );
  await assert.rejects(
    assistedBooking(clerk, {
      ...draft,
      key: randomUUID(),
      name: "Unused contact",
      phone: "0770007299",
      slot: times[2].id,
    }),
    /already booked/,
  );
  assert.deepEqual(await findReceptionPatients(clerk, "Unused contact"), []);
  await assert.rejects(
    assistedBooking(clerk, { ...input, key: randomUUID(), source: "whatsapp" }),
    /channel/,
  );
  await db().query(
    "INSERT INTO clinic_intake_options VALUES ($1,'pilot-clinic',true)",
    [workspace],
  );
  const whatsapp = await assistedBooking(clerk, {
    ...input,
    key: randomUUID(),
    source: "whatsapp",
    slot: times[3].id,
  });
  assert.equal(
    (await deskVisits(clerk, { reference: whatsapp }))[0].source,
    "whatsapp",
  );
});
test("arrival, no-show and completion obey the clinic day and lifecycle and preserve the payment and occupied slot", async () => {
  const { clerk, patient, doctor, admin, workspace, input } = await setup();
  const ref = await assistedBooking(clerk, input);
  await assert.rejects(
    deskAction(clerk, ref, 1, "check_in", randomUUID()),
    /allowed time/,
  );
  await assert.rejects(
    deskAction(clerk, ref, 1, "complete", randomUUID()),
    /allowed time/,
  );
  await assert.rejects(
    deskAction(clerk, ref, 1, "no_show", randomUUID()),
    /allowed time/,
  );
  // Move the fixture clock via a visit on today's diary in the isolated database, without a runtime clock override.
  const ins = await db().query(
    "INSERT INTO schedule_slots(workspace_id,doctor_id,visit_type_id,starts_at) VALUES($1,'clinician','pilot-visit',((now() AT TIME ZONE 'Africa/Harare')::date+time '00:00') AT TIME ZONE 'Africa/Harare') ON CONFLICT(workspace_id,doctor_id,starts_at) DO UPDATE SET published=true RETURNING id",
    [workspace],
  );
  await db().query(
    "UPDATE appointments SET slot_id=$3 WHERE workspace_id=$1 AND reference=$2",
    [workspace, ref, ins.rows[0].id],
  );
  const key = randomUUID();
  await deskAction(clerk, ref, 1, "check_in", key);
  await deskAction(clerk, ref, 1, "check_in", key);
  for (const actor of [patient, doctor, admin])
    assert.equal((await visitsFor(actor, ref))[0].status, "checked_in");
  await assert.rejects(
    deskAction(clerk, ref, 2, "no_show", randomUUID()),
    /allowed time/,
  );
  await deskAction(clerk, ref, 2, "complete", randomUUID());
  assert.equal(
    (await deskVisits(clerk, { reference: ref }))[0].status,
    "completed",
  );
  assert.equal((await visitsFor(patient, ref))[0].payment, "due");
  assert.equal(
    (
      await db().query("SELECT 1 FROM reserved_slots WHERE slot_id=$1", [
        ins.rows[0].id,
      ])
    ).rowCount,
    1,
  );
  const missed = await assistedBooking(clerk, { ...input, key: randomUUID() });
  await db().query(
    "UPDATE schedule_slots SET starts_at=(((now() AT TIME ZONE 'Africa/Harare')::date)::timestamp AT TIME ZONE 'Africa/Harare')-interval '30 minutes' WHERE workspace_id=$1 AND id=$2",
    [workspace, input.slot],
  );
  await deskAction(clerk, missed, 1, "no_show", randomUUID());
  const [missedVisit] = await visitsFor(patient, missed);
  assert.equal(missedVisit.status, "no_show");
  assert.equal(missedVisit.payment, "void");
});
test("two reminder windows suppress old jobs, failed delivery reaches the right desk, and retry reuses the provider key", async () => {
  const { workspace, clerk, patient, doctor, admin, input, times } =
    await setup();
  const [cfg] = await reminderSettings(admin);
  await saveReminderSettings(admin, cfg.id, 0, true, true);
  await assert.rejects(
    saveReminderSettings(admin, cfg.id, 0, false, false),
    /another session/,
  );
  await assert.rejects(
    saveReminderSettings(clerk, cfg.id, 1, false, false),
    /administrator/,
  );
  process.env.MEDBOOK_EMAIL_MODE = "resend";
  process.env.RESEND_API_KEY = "fake";
  process.env.MEDBOOK_EMAIL_FROM = "review@example.test";
  try {
    await assert.rejects(
      assistedBooking(clerk, { ...input, email: true }),
      /verified/,
    );
    await db().query(
      "UPDATE pilot_logins SET email_verified_at=now() WHERE workspace_id=$1 AND account_id='patient'",
      [workspace],
    );
    const ref = await assistedBooking(clerk, { ...input, email: true });
    const leads = () =>
      db().query(
        "SELECT lead_minutes,status FROM appointment_notifications WHERE workspace_id=$1 AND reference=$2 AND kind='reminder' AND channel='email' ORDER BY revision,lead_minutes",
        [workspace, ref],
      );
    assert.deepEqual(
      (await leads()).rows.map((r) => r.lead_minutes),
      [120, 1440],
    );
    await deskAction(
      clerk,
      ref,
      1,
      "move",
      randomUUID(),
      times[1].id,
      "patient_request",
    );
    assert.deepEqual(
      (await leads()).rows.map((r) => r.status),
      ["suppressed", "suppressed", "scheduled", "scheduled"],
    );
    const keys: string[] = [];
    let reachable = false;
    const fetcher: typeof fetch = async (_url, options) => {
      keys.push(new Headers(options?.headers).get("Idempotency-Key") ?? "");
      if (!reachable) throw new Error("offline");
      return Response.json({ id: "test-" + workspace });
    };
    for (let i = 0; i < 5; i++) {
      await db().query(
        "UPDATE appointment_notifications SET next_attempt_at=now() WHERE workspace_id=$1 AND due_at<=now()",
        [workspace],
      );
      await runBookingJobs(db(), { workspace, env: process.env, fetcher });
    }
    const failed = (await deskMessages(clerk)).find(
      (n) => n.status === "failed",
    )!;
    assert.ok(failed.retryable);
    assert.ok(!JSON.stringify(failed).includes("@"));
    assert.equal((await visitsFor(doctor, ref))[0].status, "confirmed");
    const other = await setup();
    await assert.rejects(
      followUpNotice(other.clerk, failed.id, "retry"),
      /Refresh/,
    );
    reachable = true;
    await followUpNotice(clerk, failed.id, "retry");
    await runBookingJobs(db(), { workspace, env: process.env, fetcher });
    assert.equal(new Set(keys).size, 1);
    await db().query(
      "UPDATE appointment_notifications SET status='failed' WHERE id=$1",
      [failed.id],
    );
    await assert.rejects(followUpNotice(clerk, failed.id, "retry"), /approved/);
    await followUpNotice(clerk, failed.id, "escalate");
    assert.equal((await clinicEscalations(admin))[0].id, failed.id);
    assert.deepEqual(await clinicEscalations(other.admin), []);
    await assert.rejects(
      finishEscalation(other.admin, failed.id),
      /unavailable/,
    );
    await assert.rejects(
      followUpNotice(clerk, failed.id, "handled"),
      /administrator/,
    );
    await finishEscalation(admin, failed.id);
    await finishEscalation(admin, failed.id);
    assert.ok((await deskMessages(clerk))[0].handled);
    assert.equal((await visitsFor(patient, ref))[0].payment, "due");
  } finally {
    delete process.env.MEDBOOK_EMAIL_MODE;
    delete process.env.RESEND_API_KEY;
    delete process.env.MEDBOOK_EMAIL_FROM;
  }
});

test("signed Resend receipts reach only the right reception desk and never resend accepted mail", async (t) => {
  const { workspace, clerk, input, admin } = await setup();
  const secret = randomBytes(32);
  const inbox = "patient" + workspace + "@example.test";
  const env = {
    MEDBOOK_EMAIL_MODE: "resend-test",
    MEDBOOK_EMAIL_FROM: "MedBook Test <onboarding@resend.dev>",
    MEDBOOK_TEST_INBOX: inbox,
    RESEND_API_KEY: "sending-only-fixture",
    MEDBOOK_RESEND_WEBHOOK_SECRET: "whsec_" + secret.toString("base64"),
  };
  for (const [key, value] of Object.entries(env)) {
    const before = process.env[key];
    process.env[key] = value;
    t.after(() => { if (before === undefined) delete process.env[key]; else process.env[key] = before; });
  }
  await db().query("UPDATE pilot_logins SET email_verified_at=now() WHERE workspace_id=$1 AND account_id='patient'", [workspace]);
  const ref = await assistedBooking(clerk, { ...input, email: true });
  const worker = poolFor(process.env.MEDBOOK_WORKER_DATABASE_URL);
  const provider = randomUUID();
  let tag = "";
  let calls = 0;
  const fetcher: typeof fetch = async (_url, options) => {
    calls++;
    assert.equal(options?.method, "POST");
    const sent = JSON.parse(String(options?.body));
    assert.deepEqual(sent.to, [inbox]);
    tag = sent.tags[0].value;
    assert.equal(sent.tags[0].name, "medbook_notice");
    assert.match(tag, /^[a-f0-9-]{36}_[a-f0-9]{64}$/);
    return Response.json({ id: provider });
  };
  await runBookingJobs(worker, { workspace, env: { ...process.env, ...env }, fetcher });
  assert.equal(calls, 1);
  const [pending] = await deskMessages(clerk, true);
  assert.equal(pending.status, "accepted");
  assert.equal(pending.reference, ref);
  await db().query("UPDATE appointment_notifications SET next_attempt_at=now() WHERE id=$1", [pending.id]);
  await runBookingJobs(worker, { workspace, env: { ...process.env, ...env }, fetcher });
  assert.equal(calls, 1);
  const { POST } = await import("../app/api/email/resend/route");
  const start = Date.now() - 60_000;
  async function receipt(type: string, offset = 0, options: {id?: string; to?: string; tag?: string; bad?: boolean; stale?: boolean} = {}) {
    const raw = JSON.stringify({ type, created_at: new Date(start + offset).toISOString(),
      data: { email_id: options.id ?? provider, to: [options.to ?? inbox],
        tags: {medbook_notice: options.tag ?? tag}, subject: "Not stored" } });
    const msg = "msg_" + randomUUID();
    const stamp = String(Math.floor(Date.now() / 1000) - (options.stale ? 301 : 0));
    const hmac = createHmac("sha256", secret).update(msg + "." + stamp + "." + raw).digest("base64");
    return POST(new Request("https://example.test/api/email/resend", { method: "POST",
      body: options.bad ? raw + " " : raw,
      headers: {"svix-id":msg, "svix-timestamp":stamp, "svix-signature":"v1," + hmac} }));
  }
  assert.equal((await receipt("email.delivered", 0, { bad:true })).status, 401);
  assert.equal((await receipt("email.delivered", 0, { stale:true })).status, 401);
  assert.equal((await receipt("email.delivered", 0, { tag:"other-project" })).status, 200);
  assert.equal((await receipt("email.delivered", 0, { to:"wrong@example.test" })).status, 200);
  assert.equal((await receipt("email.delivered", 0, { id:randomUUID() })).status, 200);
  assert.equal((await receipt("email.delivery_delayed", 1000)).status, 200);
  assert.equal((await deskMessages(clerk, true))[0].status, "accepted");
  assert.equal((await receipt("email.delivered", 2000)).status, 200);
  const [delivered] = await deskMessages(clerk, true);
  assert.equal(delivered.status, "delivered");
  assert.deepEqual(await deskMessages(clerk), []);
  const other = await setup();
  assert.deepEqual(await deskMessages(other.clerk, true), []);
  assert.equal((await receipt("email.bounced", 1000)).status, 200);
  assert.equal((await deskMessages(clerk, true))[0].status, "delivered");
  assert.equal((await receipt("email.bounced", 3000)).status, 200);
  const [failure] = await deskMessages(clerk, true);
  assert.equal(failure.status, "failed");
  assert.equal(failure.retryable, false);
  const timestamp = async () => (await db().query("SELECT updated_at FROM appointment_notifications WHERE id=$1", [pending.id])).rows[0].updated_at;
  const firstFailure = await timestamp();
  assert.equal((await receipt("email.bounced", 3000)).status, 200);
  assert.deepEqual(await timestamp(), firstFailure);
  await followUpNotice(clerk, failure.id, "escalate");
  assert.equal((await clinicEscalations(admin))[0].id, failure.id);
});

test("the restricted reception login can follow up only its own failed email", async () => {
  const { newSession } = await import("../lib/booking/identity");
  const { withClinicSession } = await import("../lib/booking/clinic-database");
  const ours = await setup();
  const other = await setup();
  const sessionFor = (actor: Actor) =>
    transaction(c => newSession(c, { workspace_id: actor.workspace, account_id: actor.account, role: actor.role }));
  const ourSession = await sessionFor(ours.clerk);
  const otherSession = await sessionFor(other.clerk);
  const env = {
    MEDBOOK_EMAIL_MODE: process.env.MEDBOOK_EMAIL_MODE,
    MEDBOOK_EMAIL_FROM: process.env.MEDBOOK_EMAIL_FROM,
    RESEND_API_KEY: process.env.RESEND_API_KEY,
  };
  process.env.MEDBOOK_EMAIL_MODE = "resend";
  process.env.RESEND_API_KEY = "fictional-test-key-never-sent";
  process.env.MEDBOOK_EMAIL_FROM = "review@example.test";
  try {
    // Provision a fictional notice without a worker or a provider call.
    await db().query(
      "UPDATE pilot_logins SET email_verified_at=now() WHERE workspace_id=$1 AND account_id='patient'",
      [ours.workspace],
    );
    const ref = await assistedBooking(ours.clerk, { ...ours.input, email: true });
    const { rows: [failed] } = await db().query(
      "UPDATE appointment_notifications SET status='failed', attempts=1, first_attempt_at=now() WHERE workspace_id=$1 AND reference=$2 AND kind='confirmation' AND channel='email' RETURNING id",
      [ours.workspace, ref],
    );
    assert.ok(failed);
    assert.deepEqual(await withClinicSession(otherSession.token, () => deskMessages(other.clerk)), []);
    await withClinicSession(ourSession.token, async () => {
      assert.equal((await deskMessages(ours.clerk))[0]?.id, failed.id);
      await followUpNotice(ours.clerk, failed.id, "handled");
      assert.equal((await deskMessages(ours.clerk))[0]?.handled, true);
    });
    await assert.rejects(
      withClinicSession(otherSession.token, () => followUpNotice(other.clerk, failed.id, "handled")),
      /Refresh the queue/,
    );
    await db().query(
      "UPDATE accounts SET disabled_at=now() WHERE workspace_id=$1 AND id=$2",
      [ours.workspace, ours.clerk.account],
    );
    await assert.rejects(
      withClinicSession(ourSession.token, () => followUpNotice(ours.clerk, failed.id, "retry")),
      /Refresh the queue/,
    );
  } finally {
    for (const [key, value] of Object.entries(env))
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
  }
});
