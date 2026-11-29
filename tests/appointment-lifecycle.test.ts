import assert from "node:assert/strict";
import { after, test } from "node:test";
import { db, closePool } from "../lib/booking/database";
import {
  actorFor,
  cancel,
  changePreviewRole,
  emailModeFor,
  newPreview,
  reschedule,
  setBlocked,
  slotsFor,
  visitsFor,
} from "../lib/booking/store";
import { bookWithPayment } from "../lib/payments/service";
import { runBookingJobs } from "../scripts/booking-worker.mjs";

after(closePool);

test("only the configured pilot inbox is emailed, including when older notices are already queued", async (t) => {
  const { patient, slots } = await setup();
  const settings = {
    MEDBOOK_EMAIL_MODE: "resend",
    MEDBOOK_EMAIL_FROM: "MedBook Pilot <onboarding@resend.dev>",
    MEDBOOK_TEST_INBOX: "owner@example.test",
    RESEND_API_KEY: "fixture",
  };
  for (const [key, value] of Object.entries(settings)) {
    const previous = process.env[key];
    process.env[key] = value;
    t.after(() => {
      if (previous === undefined) delete process.env[key];
      else process.env[key] = previous;
    });
  }

  const reserve = (index: number, email: string) =>
    bookWithPayment(patient, slots[index].id, "dr-tendai-moyo", {
      method: "clinic",
      email,
    });
  const previouslyQueued = await reserve(0, "another@example.test");
  process.env.MEDBOOK_EMAIL_MODE = "resend-test";
  assert.equal(emailModeFor(patient), "resend-test");
  const authorized = await reserve(1, "Owner@example.test");
  const preview = await reserve(2, "different@example.test");
  const { rows } = await db().query(
    "SELECT reference,email_mode FROM appointments WHERE workspace_id=$1 AND reference=ANY($2::text[])",
    [patient.workspace, [previouslyQueued, authorized, preview]],
  );
  assert.deepEqual(
    Object.fromEntries(rows.map((r) => [r.reference, r.email_mode])),
    {
      [previouslyQueued]: "resend",
      [authorized]: "resend",
      [preview]: "preview",
    },
  );
  const sent: { from: string; to: string[]; subject: string; text: string }[] =
    [];
  await runBookingJobs(db(), {
    workspace: patient.workspace,
    fetcher: async (_url, options) => {
      sent.push(JSON.parse(String(options?.body)));
      return Response.json({ id: "fixture-mail-id" });
    },
  });
  assert.equal(sent.length, 1);
  assert.equal(sent[0].from, settings.MEDBOOK_EMAIL_FROM);
  assert.equal(sent[0].subject, "MedBook pilot test · Appointment confirmed");
  assert.deepEqual(sent[0].to, [settings.MEDBOOK_TEST_INBOX]);
  assert.ok(sent[0].text.includes(authorized));
  const visits = await visitsFor(patient);
  for (const ref of [previouslyQueued, preview])
    assert.equal(
      visits
        .find((v) => v.reference === ref)
        ?.notices.find(
          (n) => n.kind === "confirmation" && n.channel === "email",
        )?.status,
      "preview",
    );
  process.env.MEDBOOK_EMAIL_FROM = "Other <other@example.test>";
  assert.equal(emailModeFor(patient), "preview");
});

async function setup() {
  const token = await newPreview();
  const patient = (await actorFor(token))!;
  const slots = (await slotsFor(patient, "doctor")).filter(
    (s) =>
      s.state === "open" &&
      Date.parse(s.starts_at) > Date.now() + 2 * 86_400_000,
  );
  return { token, patient, slots };
}

test("moving a paid visit preserves its payment, updates three roles, and replaces its reminders", async () => {
  const { token, patient, slots } = await setup();
  const [original, target, blocked, other] = slots;
  const ref = await bookWithPayment(patient, original.id, "dr-tendai-moyo", {
    method: "ecocash",
    scenario: "delayed",
    email: "patient@example.test",
  });
  const booking = async () =>
    (await visitsFor(patient)).find((v) => v.reference === ref)!;
  const held = await booking();
  assert.equal(held.notices.length, 0);
  await db().query(
    "UPDATE payment_attempts SET created_at=now()-interval '1 minute' WHERE id=$1",
    [held.payment_attempt],
  );
  const jobs = () =>
    runBookingJobs(db(), {
      workspace: patient.workspace,
      fetcher: async () => {
        throw new Error("Preview email must stay local");
      },
    });
  await jobs();
  const paid = await booking();
  assert.equal(paid.status, "confirmed");
  assert.equal(paid.payment, "paid");
  assert.equal(
    paid.notices.find((n) => n.kind === "confirmation" && n.channel === "email")
      ?.status,
    "preview",
  );
  await changePreviewRole(token, "doctor", ref);
  const doctor = (await actorFor(token))!;
  await changePreviewRole(token, "admin", ref);
  const admin = (await actorFor(token))!;
  await assert.rejects(reschedule(patient, ref, target.id, paid.revision));
  await assert.rejects(
    reschedule(
      { ...doctor, account: "another-doctor" },
      ref,
      target.id,
      paid.revision,
    ),
  );
  await setBlocked(doctor, blocked.id, true);
  await assert.rejects(reschedule(doctor, ref, blocked.id, paid.revision));
  await Promise.all([
    reschedule(doctor, ref, target.id, paid.revision),
    reschedule(doctor, ref, target.id, paid.revision),
  ]);
  await assert.rejects(reschedule(doctor, ref, other.id, paid.revision));
  await jobs();
  const moved = await booking();
  assert.equal(moved.revision, paid.revision + 1);
  assert.equal(moved.slot_id, target.id);
  assert.equal(moved.payment_attempt, paid.payment_attempt);
  assert.equal(moved.payment, "paid");
  for (const actor of [doctor, admin])
    assert.deepEqual(
      (await visitsFor(actor)).find((v) => v.reference === ref),
      moved,
    );
  const availability = await slotsFor(patient, "doctor");
  assert.equal(availability.find((s) => s.id === original.id)?.state, "open");
  assert.equal(availability.find((s) => s.id === target.id)?.state, "booked");
  const reminders = moved.notices.filter((n) => n.kind === "reminder");
  assert.equal(reminders.filter((n) => n.status === "suppressed").length, 2);
  assert.equal(reminders.filter((n) => n.status === "scheduled").length, 2);
  assert.equal(
    moved.notices.filter(
      (n) =>
        n.kind === "reschedule" &&
        n.channel === "email" &&
        n.status === "preview",
    ).length,
    1,
  );
  await cancel(patient, ref);
  await db().query(
    "UPDATE appointment_notifications SET due_at=now() WHERE workspace_id=$1 AND reference=$2 AND kind='reminder'",
    [patient.workspace, ref],
  );
  await jobs();
  const cancelled = await booking();
  assert.equal(cancelled.payment, "paid");
  assert.ok(
    cancelled.notices
      .filter((n) => n.kind === "reminder")
      .every((n) => n.status === "suppressed"),
  );
  assert.equal(
    cancelled.notices.filter((n) => n.kind === "cancellation").length,
    2,
  );
});

test("email opt-in uses a stable provider key on retry, tracks delivery and sends only the current reminder", async (t) => {
  const { patient, slots } = await setup();
  const settings = {
    MEDBOOK_EMAIL_MODE: "resend",
    RESEND_API_KEY: "fixture",
    MEDBOOK_EMAIL_FROM: "clinic@example.test",
  };
  for (const [key, value] of Object.entries(settings)) {
    const original = process.env[key];
    process.env[key] = value;
    t.after(() => {
      if (original === undefined) delete process.env[key];
      else process.env[key] = original;
    });
  }
  await assert.rejects(
    bookWithPayment(patient, slots[0].id, "dr-tendai-moyo", {
      method: "clinic",
      email: "invalid",
    }),
  );
  const ref = await bookWithPayment(patient, slots[0].id, "dr-tendai-moyo", {
    method: "clinic",
    email: "patient@example.test",
  });
  const notices = async () =>
    (await visitsFor(patient)).find((v) => v.reference === ref)!.notices;
  const keys: string[] = [];
  const fetcher: typeof fetch = async (url, opts) => {
    if (opts?.method === "POST") {
      assert.equal(String(url), "https://api.resend.com/emails");
      const body = JSON.parse(String(opts.body));
      assert.deepEqual(body.to, ["patient@example.test"]);
      assert.ok(body.text.includes(ref));
      const key = new Headers(opts.headers).get("Idempotency-Key")!;
      keys.push(key);
      if (keys.length === 1) throw new Error("Response lost");
      return Response.json({ id: key.slice("medbook/".length) });
    }
    const id = String(url).split("/").pop();
    return Response.json({ id, last_event: "delivered" });
  };
  const run = () =>
    runBookingJobs(db(), { workspace: patient.workspace, fetcher });
  const ready = () =>
    db().query(
      "UPDATE appointment_notifications SET next_attempt_at=now() WHERE workspace_id=$1 AND reference=$2",
      [patient.workspace, ref],
    );
  await run();
  await ready();
  await Promise.all([run(), run()]);
  assert.equal(keys.length, 2);
  assert.equal(keys[0], keys[1]);
  assert.equal(
    (await notices()).find(
      (n) => n.kind === "confirmation" && n.channel === "email",
    )?.status,
    "accepted",
  );
  await ready();
  await run();
  assert.equal(
    (await notices()).find(
      (n) => n.kind === "confirmation" && n.channel === "email",
    )?.status,
    "delivered",
  );
  await db().query(
    "UPDATE appointment_notifications SET due_at=now() WHERE workspace_id=$1 AND reference=$2 AND kind='reminder'",
    [patient.workspace, ref],
  );
  await Promise.all([run(), run()]);
  assert.equal(keys.length, 3);
  assert.notEqual(keys[0], keys[2]);
  assert.equal(
    (await notices()).find(
      (n) => n.kind === "reminder" && n.channel === "in_app",
    )?.status,
    "delivered",
  );
  await ready();
  await run();
  assert.equal(
    (await notices()).find(
      (n) => n.kind === "reminder" && n.channel === "email",
    )?.status,
    "delivered",
  );
});
