import { test, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import roster from "../scripts/pilot-clinic.example.json";
import { db, transaction, closePool } from "../lib/booking/database";
import { provisionClinic } from "../lib/booking/provision";
import { actorFor, book, visitsFor, slotsFor, decideRequest, cancel, reschedule } from "../lib/booking/store";
import { activateAccount, signInAccount } from "../lib/booking/identity";
import { availabilityFor, saveAvailability } from "../lib/booking/availability";
import { runBookingJobs } from "../scripts/booking-worker.mjs";
import { assistedBooking, deskVisits, deskAction, receptionTimes } from "../lib/booking/reception";
import {
  addOffering,
  saveBranch,
  offeringsFor,
  saveOffering,
  saveException,
} from "../lib/practice/settings";
import {
  staffRoster,
  inviteStaff,
  changeStaff,
  transferOwner,
} from "../lib/practice/staff";
import {
  practiceDiary,
  dailyExport,
  csvField,
  periodFor,
  plusDays,
} from "../lib/practice/diary";
import { localDay } from "../lib/booking/reception-types";
import type { Actor } from "../lib/booking/types";
after(closePool);
async function setup() {
  const workspace = randomUUID(),
    user = (account: string, role: Actor["role"]): Actor => ({
      workspace,
      role,
      account,
      name: account,
      demo: false,
    });
  const members = [
    ...roster.members,
    {
      id: "clerk",
      role: "receptionist",
      name: "Branch receptionist",
      email: "",
    },
  ].map((m) => ({ ...m, email: m.id + "." + workspace + "@example.test" }));
  const config = {
    ...roster,
    workspace,
    members,
    ownerAccountId: "coordinator",
    doctor: {
      ...roster.doctor,
      weekdays: [1, 2, 3, 4, 5, 6, 7],
      times: ["09:00", "09:30", "10:00", "10:30", "11:00", "11:30"],
    },
  };
  await transaction((c) => provisionClinic(c, config));
  const manager = user("coordinator", "admin"),
    doctor = user("clinician", "doctor"),
    clerk = user("clerk", "receptionist"),
    patient = user("patient", "patient");
  const branch = await saveBranch(
    manager,
    { name: "Second branch", city: "Harare", revision: 0, move: 30, cancel: 0 },
    "setup",
  );
  const service = {
    service: "Second consultation",
    fee: 5500,
    minutes: 45,
    buffer: 15,
    lead: 0,
    horizon: 28,
  };
  const id = await addOffering(
    manager,
    branch,
    doctor.account,
    service,
    "setup",
  );
  const calendar = await availabilityFor(doctor, id);
  assert.ok(calendar.calendar);
  await saveAvailability(doctor, id, calendar.calendar.revision, {
    weekly: Array.from({ length: 7 }, (_, i) => ({
      weekday: i + 1,
      start: 540,
      end: 720,
    })),
    daysOff: [],
  });
  const day = plusDays(localDay(), 3);
  const key = async (d: string, t: string) => {
    const {
      rows: [s],
    } = await db().query(
      "SELECT s.id,p.slug FROM schedule_slots s JOIN doctor_profiles p ON (p.workspace_id,p.doctor_id)=(s.workspace_id,s.doctor_id) WHERE s.workspace_id=$1 AND s.doctor_id=$2 AND s.starts_at=($3::date+$4::time) AT TIME ZONE 'Africa/Harare'",
      [workspace, d, day, t],
    );
    assert.ok(s);
    return s as { id: string; slug: string };
  };
  return {
    workspace,
    manager,
    doctor,
    clerk,
    patient,
    branch,
    id,
    service,
    day,
    key,
    config,
  };
}
test("two branches simultaneously reserve overlapping practitioner time only once, including the travel buffer", async () => {
  const x = await setup();
  const a = await x.key("clinician", "09:30"),
    b = await x.key(x.id, "09:00");
  const result = await Promise.allSettled([
    book(x.patient, a.id, a.slug),
    book(x.patient, b.id, b.slug),
  ]);
  assert.equal(result.filter((r) => r.status === "fulfilled").length, 1);
  assert.match(
    String(result.find((r) => r.status === "rejected")?.reason),
    /already|reserved|unavailable/,
  );
  const rows = await db().query(
    "SELECT * FROM practitioner_reservations WHERE workspace_id=$1",
    [x.workspace],
  );
  assert.equal(rows.rowCount, 1);
  const history = await visitsFor(x.doctor);
  assert.equal(history.length, 1);
  await assert.rejects(book(x.patient, a.id, a.slug));
  await assert.rejects(book(x.patient, b.id, b.slug));
  const free = await x.key("clinician", "10:00");
  assert.ok(
    (await slotsFor(x.patient, "clinician")).find((t) => t.id === free.id)
      ?.state === "open",
  );
});
test("branch occupancy is shared by walk-in and patient booking, calendar and audited minimal export", async () => {
  const x = await setup(),
    b = await x.key(x.id, "09:00"),
    a = await x.key("clinician", "09:30");
  const ref = await book(x.patient, b.id, b.slug);
  assert.equal((await visitsFor(x.patient, ref))[0].amount_cents, 5500);
  assert.equal(
    (await slotsFor(x.patient, "clinician")).find((t) => t.id === a.id)?.state,
    "blocked",
  );
  assert.ok(
    !(await receptionTimes(x.clerk, a.slug)).some((s) => s.id === a.id),
  );
  for (const view of ["day", "week", "month", "agenda"]) {
    const result = await practiceDiary(x.doctor, {
      branch: x.branch,
      date: x.day,
      view,
    });
    assert.ok(result.events.some((e) => e.reference === ref));
  }
  assert.ok(
    !(
      await practiceDiary(x.clerk, { date: x.day, branch: "pilot-clinic" })
    ).events.some((e) => e.reference === ref),
  );
  await assert.rejects(
    practiceDiary(x.clerk, { branch: x.branch, date: x.day }),
  );
  await assert.rejects(
    dailyExport(x.clerk, { branch: x.branch, date: x.day }, "csv"),
  );
  await assert.rejects(
    practiceDiary(x.patient, { branch: x.branch, date: x.day }),
  );
  const e = await dailyExport(
    x.manager,
    { branch: x.branch, date: x.day },
    "print",
  );
  assert.deepEqual(e.rows, [["09:00", ref, "Pilot Clinician", "Confirmed"]]);
  assert.ok(!JSON.stringify(e).includes("Pilot Patient"));
  const log = await db().query(
    "SELECT actor_id,target,reason,outcome FROM practice_audit WHERE workspace_id=$1 AND event='diary_print'",
    [x.workspace],
  );
  assert.deepEqual(log.rows[0], {
    actor_id: x.manager.account,
    target: x.day,
    reason: "daily_diary",
    outcome: "1 rows",
  });
  assert.equal(csvField("=1+2"), '"\'=1+2"');
  assert.equal(csvField('A,"B"'), '"A,""B"""');
});
test("service, branch and exceptional hours publish with stale-edit checks while past agreements and charges remain intact", async () => {
  const x = await setup();
  const b = await x.key(x.id, "09:00"),
    ref = await book(x.patient, b.id, b.slug);
  let o = (await offeringsFor(x.manager)).find((o) => o.id === x.id)!;
  await saveOffering(
    x.manager,
    x.id,
    o.revision,
    {
      ...x.service,
      service: "Extended service",
      fee: 6800,
      minutes: 60,
      horizon: 8,
      lead: 90,
    },
    "scheduling",
  );
  await assert.rejects(
    saveOffering(x.manager, x.id, o.revision, x.service, "setup"),
    /Reload/,
  );
  const existing = (await visitsFor(x.patient, ref))[0];
  assert.equal(existing.amount_cents, 5500);
  assert.equal(existing.visit, "Second consultation");
  assert.equal(existing.minutes, 45);
  const stale = await x.key(x.id, "11:00");
  await assert.rejects(
    book(x.patient, stale.id, stale.slug, undefined, undefined, 5500),
    /fee|unavailable/,
  );
  o = (await offeringsFor(x.doctor)).find((o) => o.id === x.id)!;
  await saveException(x.doctor, x.id, o.revision, x.day, 840, 960, false);
  await assert.rejects(
    saveException(x.doctor, x.id, o.revision, x.day, 900, 960, false),
    /reload/,
  );
  const times = (await slotsFor(x.patient, x.id)).filter(
    (t) => t.starts_at.startsWith(x.day) && t.state === "open",
  );
  assert.equal(times.length, 1);
  assert.equal(new Date(times[0].starts_at).getUTCHours(), 12);
  assert.equal((await visitsFor(x.doctor, ref))[0].status, "confirmed");
  const branch = await saveBranch(
    x.manager,
    {
      id: x.branch,
      revision: 1,
      name: "Renamed branch",
      city: "Harare",
      move: null,
      cancel: 120,
    },
    "setup",
  );
  assert.equal(branch, x.branch);
  assert.equal((await visitsFor(x.patient, ref))[0].clinic, "Second branch");
  assert.equal((await visitsFor(x.patient, ref))[0].cancel_notice_minutes, 0);
  await assert.rejects(
    saveBranch(
      x.manager,
      {
        id: x.branch,
        revision: 1,
        name: "Stale",
        city: "Harare",
        move: null,
        cancel: 0,
      },
      "setup",
    ),
    /Reload/,
  );
});
test("staff invitations, session revocation, branch reassignment and two-sided ownership enforce durable authority", async () => {
  const x = await setup(),
    pass = "Practice operation rehearsal " + randomUUID();
  const invite = await inviteStaff(
    x.manager,
    {
      role: "receptionist",
      name: "Second clerk",
      email: "desk." + x.workspace + "@example.test",
      branch: x.branch,
      discipline: "",
    },
    "staffing",
  );
  const replace = await changeStaff(
    x.manager,
    invite.id,
    "reissue",
    "",
    "permissions",
  );
  assert.equal(await activateAccount(invite.code, pass), null);
  const session = await activateAccount(replace.code!, pass);
  assert.ok(session);
  const actor = await actorFor(session.token);
  assert.ok(actor);
  assert.equal(
    (await practiceDiary(actor, { date: x.day })).branch.id,
    x.branch,
  );
  await changeStaff(x.manager, invite.id, "assign", "pilot-clinic", "staffing");
  await assert.rejects(
    dailyExport(actor, { branch: x.branch, date: x.day }, "csv"),
  );
  await changeStaff(x.manager, invite.id, "revoke", "", "permissions");
  assert.equal(await actorFor(session.token), null);
  assert.equal(
    await signInAccount("desk." + x.workspace + "@example.test", pass),
    null,
  );
  await assert.rejects(practiceDiary(actor, { date: x.day }));
  await assert.rejects(
    changeStaff(x.manager, x.manager.account, "revoke", "", "permissions"),
    /ownership/,
  );
  await assert.rejects(
    db().query("DELETE FROM practice_owners WHERE workspace_id=$1", [
      x.workspace,
    ]),
  );
  const nominee = await inviteStaff(
    x.manager,
    {
      role: "admin",
      name: "Second manager",
      email: "second." + x.workspace + "@example.test",
      branch: "",
      discipline: "",
    },
    "staffing",
  );
  await assert.rejects(
    transferOwner(x.manager, "propose", nominee.id, "permissions"),
    /activated/,
  );
  const ss = await activateAccount(nominee.code, pass);
  assert.ok(ss);
  const other = await actorFor(ss.token);
  assert.ok(other);
  await assert.rejects(transferOwner(other, "accept", "", "permissions"));
  await transferOwner(x.manager, "propose", nominee.id, "permissions");
  await assert.rejects(transferOwner(x.manager, "accept", "", "permissions"));
  await transferOwner(
    other,
    "accept",
    "",
    "permissions",
    (await staffRoster(other)).transfer.offer_id,
  );
  assert.equal((await staffRoster(other)).owner, true);
  assert.equal((await staffRoster(x.manager)).owner, false);
  await assert.rejects(
    changeStaff(x.manager, other.account, "revoke", "", "permissions"),
  );
  await assert.rejects(
    db().query(
      "UPDATE practice_audit SET outcome='rewritten' WHERE workspace_id=$1",
      [x.workspace],
    ),
  );
});
test("week and month navigation agree at the year boundary", () => {
  assert.deepEqual(periodFor("2027-01-01", "week"), {
    from: "2026-12-28",
    to: "2027-01-04",
    previous: "2026-12-25",
    next: "2027-01-08",
  });
  assert.deepEqual(periodFor("2026-12-31", "month"), {
    from: "2026-12-01",
    to: "2027-01-01",
    previous: "2026-11-01",
    next: "2027-01-01",
  });
});
test("a branch alias cannot become a second identity and a saved consultation cannot silently change during checkout", async () => {
  const x = await setup();
  await assert.rejects(
    addOffering(
      x.manager,
      x.branch,
      x.id,
      { ...x.service, service: "Alias copy" },
      "setup",
    ),
    /named practitioner/,
  );
  await assert.rejects(
    db().query(
      "UPDATE doctors SET practitioner_id=$3 WHERE workspace_id=$1 AND id=$2",
      [x.workspace, x.doctor.account, x.id],
    ),
  );
  const slot = await x.key(x.id, "09:00");
  const offer = (await offeringsFor(x.manager)).find((o) => o.id === x.id)!;
  await saveOffering(
    x.manager,
    x.id,
    offer.revision,
    { ...x.service, service: "Renamed consultation" },
    "scheduling",
  );
  await assert.rejects(
    book(
      x.patient,
      slot.id,
      slot.slug,
      undefined,
      undefined,
      x.service.fee,
      randomUUID(),
      undefined,
      { name: x.service.service, minutes: x.service.minutes },
    ),
    /duration changed/,
  );
  const ref = await book(x.patient, slot.id, slot.slug);
  const another = await x.key("clinician", "11:00");
  await assert.rejects(
    db().query(
      "UPDATE appointments SET slot_id=$3 WHERE workspace_id=$1 AND reference=$2",
      [x.workspace, ref, another.id],
    ),
    /original branch/,
  );
});
test("old longer appointments can move into current hours using their original duration and buffer", async () => {
  const x = await setup();
  const slot = await x.key(x.id, "09:00");
  const ref = await book(x.patient, slot.id, slot.slug);
  const o = (await offeringsFor(x.manager)).find((o) => o.id === x.id)!;
  await saveOffering(
    x.manager,
    x.id,
    o.revision,
    { ...x.service, minutes: 15, buffer: 0 },
    "setup",
  );
  const { moveTimes } = await import("../lib/booking/move-times");
  const { reschedule } = await import("../lib/booking/store");
  const opts = await moveTimes(x.patient, ref);
  const sameDay = opts.filter((t) => localDay(new Date(t.starts_at)) === x.day);
  assert.ok(!sameDay.some((t) => t.starts_at.endsWith("09:45:00.000Z")));
  const open = sameDay.find((t) => t.starts_at.endsWith("08:00:00.000Z"));
  assert.ok(open);
  await reschedule(x.patient, ref, open.id, 1, randomUUID());
  const visit = (await visitsFor(x.patient, ref))[0];
  assert.equal(visit.minutes, 45);
  assert.equal(visit.starts_at, open.starts_at);
});

async function useReview(x: Awaited<ReturnType<typeof setup>>, id: string) {
  const offering = (await offeringsFor(x.manager)).find((o) => o.id === id)!;
  await saveOffering(
    x.manager,
    id,
    offering.revision,
    { ...offering, bookingMode: "request" },
    "setup",
  );
}
test("a requested secondary service holds the same practitioner across branches and approval confirms the original terms and reference", async () => {
  const x = await setup();
  await useReview(x, x.id);
  const t = await x.key(x.id, "09:00"),
    conflict = await x.key("clinician", "09:30");
  const key = randomUUID(),
    make = () =>
      book(
        x.patient,
        t.id,
        t.slug,
        undefined,
        undefined,
        5500,
        key,
        undefined,
        undefined,
        "request/24",
      );
  const [reference, replay] = await Promise.all([make(), make()]);
  assert.equal(replay, reference);
  const [pending] = await visitsFor(x.patient, reference);
  assert.equal(pending.status, "pending_review");
  assert.equal(pending.payment, "not_due");
  assert.equal(pending.hold_until, pending.request_deadline);
  assert.deepEqual(
    pending.notices.map((n) => n.kind),
    ["request_received"],
  );
  assert.equal((await visitsFor(x.doctor, reference))[0].can_review, true);
  assert.equal((await visitsFor(x.manager, reference))[0].can_review, false);
  assert.deepEqual(await deskVisits(x.clerk, { reference }), []);
  assert.ok(
    !(await receptionTimes(x.clerk, conflict.slug)).some(
      (s) => s.id === conflict.id,
    ),
  );
  await assert.rejects(
    book(x.patient, conflict.id, conflict.slug),
    /reserved|unavailable/i,
  );
  await assert.rejects(
    reschedule(x.patient, reference, conflict.id, 1, randomUUID()),
    /confirmed/i,
  );
  const o = (await offeringsFor(x.manager)).find((o) => o.id === x.id)!;
  await saveOffering(
    x.manager,
    x.id,
    o.revision,
    { ...o, fee: 6500, bookingMode: "instant" },
    "setup",
  );
  const decisionKey = randomUUID();
  const decide = () =>
    decideRequest(x.doctor, reference, 1, "approve", null, decisionKey);
  assert.deepEqual(await Promise.all([decide(), decide()]), [
    reference,
    reference,
  ]);
  for (const actor of [x.patient, x.doctor, x.manager]) {
    const [v] = await visitsFor(actor, reference);
    assert.equal(v.status, "confirmed");
    assert.equal(v.payment, "due");
    assert.equal(v.amount_cents, 5500);
    assert.equal(v.request_deadline, pending.request_deadline);
    assert.ok(v.reviewed_at);
    assert.equal(v.revision, 2);
    assert.equal(v.notices.filter((n) => n.kind === "confirmation").length, 1);
    assert.ok(v.notices.some((n) => n.kind === "reminder"));
  }
  const result = await db().query(
    "SELECT hold_until,minutes,buffer_minutes FROM practitioner_reservations WHERE workspace_id=$1 AND reference=$2",
    [x.workspace, reference],
  );
  assert.deepEqual(result.rows, [
    { hold_until: null, minutes: 45, buffer_minutes: 15 },
  ]);
  await assert.rejects(
    decideRequest(
      x.doctor,
      reference,
      1,
      "decline",
      "contact_clinic",
      decisionKey,
    ),
  );
});

test("assisted requests respect the branch deadline, stale checkout, deferred payment and assigned practitioner authority", async () => {
  const x = await setup(),
    t = await x.key("clinician", "10:00");
  await useReview(x, "clinician");
  await saveBranch(
    x.manager,
    {
      id: "pilot-clinic",
      revision: 1,
      name: x.config.clinic,
      city: x.config.city,
      move: 120,
      cancel: 10080,
      requestHours: 6,
    },
    "setup",
  );
  const reserve = {
    key: randomUUID(),
    slot: t.id,
    service: t.slug,
    patient: "patient",
    name: "",
    phone: "",
    fee: 3500,
    source: "phone" as const,
    email: false,
    distinct: false,
  };
  await assert.rejects(
    assistedBooking(x.clerk, { ...reserve, expectedBookingPolicy: "instant" }),
    /policy changed/,
  );
  await assert.rejects(
    book(
      x.patient,
      t.id,
      t.slug,
      undefined,
      undefined,
      undefined,
      randomUUID(),
      undefined,
      undefined,
      "request/24",
    ),
    /policy changed/,
  );
  await assert.rejects(
    book(x.patient, t.id, t.slug, {
      id: randomUUID(),
      mode: "simulator",
      method: "ecocash",
      scenario: "success",
    }),
    /approval/,
  );
  const reference = await assistedBooking(x.clerk, {
    ...reserve,
    expectedBookingPolicy: "request/6",
  });
  const [v] = await visitsFor(x.patient, reference);
  assert.equal(
    (await deskVisits(x.clerk, { reference }))[0].status,
    "pending_review",
  );
  assert.ok(
    Math.abs(
      Date.parse(v.request_deadline!) - Date.parse(v.created_at) - 6 * 3600000,
    ) < 6000,
  );
  await db().query(
    "INSERT INTO accounts(workspace_id,id,role,name) VALUES($1,'other','doctor','Other practitioner')",
    [x.workspace],
  );
  for (const actor of [
    x.patient,
    x.clerk,
    x.manager,
    { ...x.doctor, account: "other" },
    { ...x.doctor, workspace: randomUUID() },
  ])
    await assert.rejects(
      decideRequest(actor, reference, 1, "approve", null, randomUUID()),
    );
  await assert.rejects(
    deskAction(x.clerk, reference, 1, "check_in", randomUUID()),
  );
  await assert.rejects(
    decideRequest(
      x.doctor,
      reference,
      1,
      "decline",
      "unrestricted text",
      randomUUID(),
    ),
  );
  await decideRequest(
    x.doctor,
    reference,
    1,
    "decline",
    "schedule_conflict",
    randomUUID(),
  );
  const [rejected] = await deskVisits(x.clerk, { reference });
  assert.equal(rejected.status, "declined");
  assert.equal(rejected.payment, "void");
  assert.equal(rejected.decline_reason, "schedule_conflict");
  assert.ok(
    (await visitsFor(x.patient, reference))[0].notices.some(
      (n) => n.kind === "request_declined",
    ),
  );
  const second = await book(x.patient, t.id, t.slug);
  await cancel(x.patient, second, 1, randomUUID());
  const [withdrawn] = await visitsFor(x.patient, second);
  assert.equal(withdrawn.status, "cancelled");
  assert.equal(withdrawn.payment, "void");
  assert.ok(withdrawn.notices.some((n) => n.kind === "request_withdrawn"));
  assert.equal(
    (
      await db().query(
        "SELECT id FROM payment_attempts WHERE workspace_id=$1",
        [x.workspace],
      )
    ).rowCount,
    0,
  );
});

test("a timed-out request is released across services, attributed to the system and delivered as an expiry", async () => {
  const x = await setup(),
    t = await x.key(x.id, "09:00"),
    conflict = await x.key("clinician", "09:30");
  await transaction(async (c) => {
    await c.query(
      `INSERT INTO appointments(workspace_id,reference,slot_id,patient_id,status,hold_until,request_deadline,request_window_hours,notification_email,email_mode)
     SELECT $1,'MB-REQUESTTEST',$2,'patient','pending_review',cutoff,cutoff,1,'patient@example.test','preview' FROM (SELECT clock_timestamp()+interval '0.5 second' cutoff) t`,
      [x.workspace, t.id],
    );
    await c.query(
      "INSERT INTO payments(workspace_id,reference,amount_cents,currency,method,status) VALUES($1,'MB-REQUESTTEST',5500,'USD','clinic','not_due')",
      [x.workspace],
    );
  });
  await db().query("SELECT pg_sleep(0.6)");
  await assert.rejects(
    decideRequest(x.doctor, "MB-REQUESTTEST", 1, "approve", null, randomUUID()),
  );
  const replacement = await book(x.patient, conflict.id, conflict.slug);
  assert.ok(replacement);
  await runBookingJobs(db(), { workspace: x.workspace });
  const [expired] = await visitsFor(x.patient, "MB-REQUESTTEST");
  assert.equal(expired.status, "request_expired");
  assert.equal(expired.payment, "void");
  assert.equal(expired.revision, 2);
  assert.equal(
    expired.notices.find(
      (n) => n.kind === "request_expired" && n.channel === "email",
    )?.status,
    "preview",
  );
  assert.ok(
    !expired.notices.some((n) => ["confirmation", "reminder"].includes(n.kind)),
  );
  assert.deepEqual(
    (
      await db().query(
        "SELECT actor_id FROM appointment_changes WHERE workspace_id=$1 AND reference=$2 AND event='request_expired'",
        [x.workspace, expired.reference],
      )
    ).rows,
    [{ actor_id: null }],
  );
  assert.deepEqual(
    (
      await db().query(
        "SELECT actor_id FROM appointment_changes WHERE workspace_id=$1 AND reference=$2",
        [x.workspace, replacement],
      )
    ).rows,
    [{ actor_id: "patient" }],
  );
});
test("approval rechecks the slot and credential and a competing decision can win only once", async () => {
  const x = await setup(),
    t = await x.key("clinician", "10:00");
  await useReview(x, "clinician");
  const ref = await book(x.patient, t.id, t.slug);
  await db().query("UPDATE schedule_slots SET published=false WHERE id=$1", [
    t.id,
  ]);
  await assert.rejects(
    decideRequest(x.doctor, ref, 1, "approve", null, randomUUID()),
    /no longer be approved/,
  );
  await db().query("UPDATE schedule_slots SET published=true WHERE id=$1", [
    t.id,
  ]);
  await db().query(
    "INSERT INTO platform_verification_cases(workspace_id,kind,clinic_id,doctor_id,state,safety_hold,regulator,registration,scope,submitted_facts,submitted_at) VALUES($1,'provider','pilot-clinic','clinician','suspended',true,'Fixture','TEST','Fixture','{}',now())",
    [x.workspace],
  );
  await assert.rejects(
    decideRequest(x.doctor, ref, 1, "approve", null, randomUUID()),
    /no longer be approved/,
  );
  assert.equal((await visitsFor(x.patient, ref))[0].payment, "not_due");
  const decisions = await Promise.allSettled([
    decideRequest(x.doctor, ref, 1, "decline", "contact_clinic", randomUUID()),
    cancel(x.patient, ref, 1, randomUUID()),
  ]);
  assert.equal(decisions.filter((d) => d.status === "fulfilled").length, 1);
  const [result] = await visitsFor(x.patient, ref);
  assert.equal(result.payment, "void");
  assert.equal(result.revision, 2);
  assert.ok(["cancelled", "declined"].includes(result.status));
});

test("approval checks the snapshotted visit length when the clinic shortens its hours and service", async () => {
  const x = await setup();
  await useReview(x, x.id);
  const t = await x.key(x.id, "09:00"),
    ref = await book(x.patient, t.id, t.slug);
  const first = (await offeringsFor(x.manager)).find((o) => o.id === x.id)!;
  await saveOffering(
    x.manager,
    x.id,
    first.revision,
    { ...first, minutes: 15, buffer: 0, bookingMode: "request" },
    "scheduling",
  );
  const calendar = await availabilityFor(x.doctor, x.id);
  await saveAvailability(x.doctor, x.id, calendar.calendar!.revision, {
    weekly: Array.from({ length: 7 }, (_, i) => ({
      weekday: i + 1,
      start: 540,
      end: 570,
    })),
    daysOff: [],
  });
  assert.equal(
    (
      await db().query("SELECT published FROM schedule_slots WHERE id=$1", [
        t.id,
      ])
    ).rows[0].published,
    true,
  );
  await assert.rejects(
    decideRequest(x.doctor, ref, 1, "approve", null, randomUUID()),
    /no longer be approved/,
  );
  await decideRequest(
    x.doctor,
    ref,
    1,
    "decline",
    "schedule_conflict",
    randomUUID(),
  );
  assert.equal((await visitsFor(x.patient, ref))[0].minutes, 45);
});

test("an individual owner can review their own clinical identity and cannot acquire it through an ownership transfer", async () => {
  const x = await setup();
  await db().query(
    "INSERT INTO provider_onboarding(workspace_id,kind,clinic_id,doctor_id) VALUES($1,'individual','pilot-clinic','clinician')",
    [x.workspace],
  );
  await db().query(
    "INSERT INTO practice_audit(workspace_id,actor_id,event,target,clinic_id,reason) VALUES($1,'coordinator','onboarding_profile_created','clinician','pilot-clinic','setup')",
    [x.workspace],
  );
  const eligible = async (account: string, clinician: string) =>
    (
      await db().query("SELECT medbook_request_reviewer($1,$2,$3) allowed", [
        x.workspace,
        clinician,
        account,
      ])
    ).rows[0].allowed;
  assert.equal(await eligible(x.manager.account, "clinician"), true);
  assert.equal(
    await eligible(x.manager.account, "another-practitioner"),
    false,
  );
  const nominee = await inviteStaff(
    x.manager,
    {
      role: "admin",
      name: "Replacement owner",
      email: "replacement." + x.workspace + "@example.test",
      branch: "",
      discipline: "",
    },
    "staffing",
  );
  const session = await activateAccount(
    nominee.code,
    "Fictional replacement " + randomUUID(),
  );
  assert.ok(session);
  const replacement = await actorFor(session.token);
  assert.ok(replacement);
  await transferOwner(x.manager, "propose", nominee.id, "permissions");
  const offer = (await staffRoster(replacement)).transfer;
  await transferOwner(replacement, "accept", "", "permissions", offer.offer_id);
  assert.equal(await eligible(nominee.id, "clinician"), false);
  assert.equal(await eligible(x.manager.account, "clinician"), false);
});
