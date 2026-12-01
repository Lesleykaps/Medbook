import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { billingUsage, expansionLimits } from "../lib/billing/entitlements";
import { closePool, db, transaction } from "../lib/booking/database";
import { activateAccount } from "../lib/booking/identity";
import { provisionClinic } from "../lib/booking/provision";
import { localDay } from "../lib/booking/reception-types";
import { actorFor, book, cancel, visitsFor } from "../lib/booking/store";
import type { Actor } from "../lib/booking/types";
import { dailyExport } from "../lib/practice/diary";
import { addOffering, saveBranch } from "../lib/practice/settings";
import { changeStaff, inviteStaff, staffRoster } from "../lib/practice/staff";
import example from "../scripts/pilot-clinic.example.json";

after(closePool);
const service = {
  service: "Review visit",
  fee: 2500,
  minutes: 30,
  buffer: 0,
  lead: 0,
  horizon: 28,
};
async function setup() {
  const workspace = randomUUID();
  const config = {
    ...example,
    workspace,
    ownerAccountId: "coordinator",
    members: example.members.map((m) => ({
      ...m,
      email: m.id + "." + workspace + "@example.test",
    })),
  };
  const invitations = await transaction((c) => provisionClinic(c, config));
  const practitionerCode = invitations.find(
    (invitation) => invitation.role === "doctor",
  )!.code;
  const actor = (account: string, role: Actor["role"]): Actor => ({
    workspace,
    account,
    role,
    name: account,
    demo: false,
  });
  const owner = actor("coordinator", "admin"),
    patient = actor("patient", "patient");
  const invite = (role: "doctor" | "receptionist" | "admin" = "doctor") =>
    inviteStaff(
      owner,
      {
        name: "Fictional Member",
        role,
        email: "staff." + randomUUID() + "@example.test",
        branch: "pilot-clinic",
        discipline: "General practice",
      },
      "staffing",
    );
  const branch = (name: string) =>
    saveBranch(
      owner,
      { name, city: "Harare", revision: 0, move: null, cancel: 0 },
      "setup",
    );
  const enroll = (plan: string) =>
    db().query(
      `INSERT INTO practice_subscriptions(workspace_id,plan_version,term_kind,period_start,period_end)
     VALUES($1,$2,'active',now(),now()+interval '1 month')`,
      [workspace, plan],
    );
  return {
    workspace,
    config,
    practitionerCode,
    owner,
    patient,
    invite,
    branch,
    enroll,
  };
}

test("capacity counts named reserved seats once, serializes the last branch and seat, and preserves a downgraded roster", async () => {
  const x = await setup();
  const activePractitioner = await activateAccount(
    x.practitionerCode,
    "Fictional account " + randomUUID(),
  );
  assert.ok(activePractitioner);
  await addOffering(x.owner, "pilot-clinic", "clinician", service, "setup");
  assert.deepEqual(await billingUsage(db(), x.workspace), {
    seats: 1,
    branches: 1,
    emails: 0,
  });
  assert.equal((await expansionLimits(db(), x.workspace)).branch, null);
  await x.enroll("clinic-1");
  const pending = await x.invite();
  await Promise.all([x.invite(), x.invite()]);
  const seats = await Promise.allSettled([x.invite(), x.invite()]);
  const branches = await Promise.allSettled([
    x.branch("First room"),
    x.branch("Second room"),
  ]);
  assert.equal(seats.filter((s) => s.status === "fulfilled").length, 1);
  assert.equal(branches.filter((s) => s.status === "fulfilled").length, 1);
  assert.deepEqual(await billingUsage(db(), x.workspace), {
    seats: 5,
    branches: 2,
    emails: 0,
  });

  await db().query(
    `UPDATE practice_subscriptions SET period_start=now()-interval '1 month',period_end=now()-interval '1 second',
    next_plan_version='basic-1',next_start=now()-interval '1 second',next_end=NULL WHERE workspace_id=$1`,
    [x.workspace],
  );
  const roster = await staffRoster(x.owner);
  assert.ok(
    roster.limits.doctor && roster.limits.branch && roster.limits.receptionist,
  );
  assert.equal(
    roster.members.filter((m) => m.role === "doctor" && m.status === "Invited")
      .length,
    4,
  );
  assert.equal(
    (await actorFor(activePractitioner.token))?.account,
    "clinician",
  );
  const rotated = await changeStaff(
    x.owner,
    pending.id,
    "reissue",
    "",
    "staffing",
  );
  assert.ok(rotated.code);
  assert.equal(
    await activateAccount(pending.code, "Fictional phrase " + randomUUID()),
    null,
  );
  await assert.rejects(x.invite(), /practitioner seat/);
  await assert.rejects(x.invite("receptionist"), /reception access/);
  await assert.rejects(x.branch("Third room"), /branches/);
  await db().query(
    "UPDATE pilot_logins SET invite_expires_at=now()-interval '1 day' WHERE workspace_id=$1 AND account_id=$2",
    [x.workspace, pending.id],
  );
  await assert.rejects(
    changeStaff(x.owner, pending.id, "reissue", "", "staffing"),
    /practitioner seat/,
  );
  assert.equal((await billingUsage(db(), x.workspace)).seats, 4);
  assert.ok((await x.invite("admin")).code);
});

test("expiry preserves booking, cancellation, scoped export and revocation while new paid capacity pauses", async () => {
  const x = await setup();
  await x.enroll("clinic-1");
  const reserved = await x.invite();
  const {
    rows: [slot],
  } = await db().query(
    `SELECT id,starts_at FROM practice_slot_options WHERE workspace_id=$1 AND doctor_id='clinician'
     AND starts_at>now()+interval '1 day' AND offered AND free ORDER BY starts_at LIMIT 1`,
    [x.workspace],
  );
  const ref = await book(x.patient, slot.id, x.config.doctor.slug);
  for (const days of [1, 4]) {
    await db().query(
      "UPDATE practice_subscriptions SET period_start=now()-interval '2 months',period_end=now()-make_interval(days=>$2) WHERE workspace_id=$1",
      [x.workspace, days],
    );
    const limits = await expansionLimits(db(), x.workspace);
    assert.equal(limits.branch, null);
    assert.equal(limits.doctor, null);
  }
  await db().query(
    "UPDATE practice_subscriptions SET cancel_at_end=true WHERE workspace_id=$1",
    [x.workspace],
  );
  await assert.rejects(x.branch("Cancelled term"), /cancelled/);
  await db().query(
    "UPDATE practice_subscriptions SET cancel_at_end=false,period_end=now()-interval '9 days' WHERE workspace_id=$1",
    [x.workspace],
  );
  await assert.rejects(
    addOffering(x.owner, "pilot-clinic", "clinician", service, "setup"),
    /expired/,
  );
  await assert.rejects(x.invite(), /expired/);
  await assert.rejects(
    changeStaff(x.owner, reserved.id, "reissue", "", "staffing"),
    /expired/,
  );
  assert.equal((await visitsFor(x.patient, ref))[0].status, "confirmed");
  const q = { branch: "pilot-clinic", date: localDay(slot.starts_at) };
  assert.ok(
    (await dailyExport(x.owner, q, "csv")).rows.some((row) =>
      row.includes(ref),
    ),
  );
  await cancel(x.patient, ref);
  assert.equal((await visitsFor(x.patient, ref))[0].status, "cancelled");
  assert.ok(
    (await dailyExport(x.owner, q, "print")).rows.some(
      (row) => row.includes(ref) && row.includes("Cancelled"),
    ),
  );
  await changeStaff(x.owner, reserved.id, "revoke", "", "permissions");
  assert.equal((await billingUsage(db(), x.workspace)).seats, 1);
  await db().query(
    "UPDATE practice_subscriptions SET suspended_at=now() WHERE workspace_id=$1",
    [x.workspace],
  );
  await assert.rejects(x.branch("Paused room"), /suspended/);
  await assert.rejects(x.invite("receptionist"), /suspended/);
  const next = (
    await db().query(
      "SELECT id FROM practice_slot_options WHERE workspace_id=$1 AND doctor_id='clinician' AND offered AND free ORDER BY starts_at LIMIT 1",
      [x.workspace],
    )
  ).rows[0];
  assert.ok(await book(x.patient, next.id, x.config.doctor.slug));
});

test("bootstrap reissues consume capacity and a new enterprise contract with empty numeric limits can add capacity", async () => {
  const x = await setup();
  await x.enroll("basic-1");
  const clerk = {
    id: "front-desk",
    name: "Fictional Receptionist",
    role: "receptionist",
    email: "clerk." + x.workspace + "@example.test",
  };
  await assert.rejects(
    transaction((c) =>
      provisionClinic(c, {
        ...x.config,
        members: [...x.config.members, clerk],
      }),
    ),
    /reception access/,
  );
  assert.equal(
    (
      await db().query("SELECT FROM accounts WHERE workspace_id=$1 AND id=$2", [
        x.workspace,
        clerk.id,
      ])
    ).rowCount,
    0,
  );
  await db().query(
    "UPDATE practice_subscriptions SET plan_version='enterprise-1' WHERE workspace_id=$1",
    [x.workspace],
  );
  assert.equal((await expansionLimits(db(), x.workspace)).doctor, null);
  assert.ok(await x.invite());
  assert.ok(await x.branch("Consulting room"));
});

test("monthly email usage counts unique provider-backed jobs and excludes preview, unsent and earlier months", async () => {
  const x = await setup();
  const slot = (
    await db().query(
      "SELECT id FROM practice_slot_options WHERE workspace_id=$1 AND doctor_id='clinician' AND offered AND free ORDER BY starts_at LIMIT 1",
      [x.workspace],
    )
  ).rows[0];
  const ref = await book(x.patient, slot.id, x.config.doctor.slug);
  await db().query(
    `WITH month AS (SELECT date_trunc('month',now() AT TIME ZONE 'Africa/Harare') AT TIME ZONE 'Africa/Harare' AS start)
     INSERT INTO appointment_notifications(workspace_id,reference,revision,kind,channel,visit_at,due_at,status,provider_id,first_attempt_at,attempts,lead_minutes)
     SELECT $1,$2,1,kind,'email',now(),now(),status,CASE WHEN tracked THEN gen_random_uuid()::text END,start+offset_time,3,CASE WHEN kind='reminder' THEN 1440 ELSE 0 END
     FROM month CROSS JOIN (VALUES ('confirmation','accepted',true,interval '0 seconds'),('reminder','preview',false,interval '0 seconds'),
       ('reschedule','failed',false,interval '0 seconds'),('cancellation','delivered',true,interval '-1 second')) AS n(kind,status,tracked,offset_time)`,
    [x.workspace, ref],
  );
  assert.equal((await billingUsage(db(), x.workspace)).emails, 1);
  await db().query(
    "UPDATE appointment_notifications SET status='delivered',updated_at=now(),attempts=4 WHERE workspace_id=$1 AND channel='email' AND kind='confirmation'",
    [x.workspace],
  );
  assert.equal((await billingUsage(db(), x.workspace)).emails, 1);
});

test("practitioner activation revalidates the invitation after waiting on a capacity change", async () => {
  const x = await setup();
  await x.enroll("professional-1");
  const locked = await db().connect();
  try {
    await locked.query("BEGIN");
    await locked.query("SELECT id FROM workspaces WHERE id=$1 FOR UPDATE", [
      x.workspace,
    ]);
    await db().query(
      "UPDATE pilot_logins SET invite_expires_at=clock_timestamp()+interval '600 milliseconds' WHERE workspace_id=$1 AND account_id='clinician'",
      [x.workspace],
    );
    const activation = activateAccount(
      x.practitionerCode,
      "Fictional account " + randomUUID(),
    );
    await locked.query("SELECT pg_sleep(0.8)");
    await locked.query("COMMIT");
    assert.equal(await activation, null);
    assert.ok(await x.invite());
    assert.equal((await billingUsage(db(), x.workspace)).seats, 1);
  } finally {
    await locked.query("ROLLBACK");
    locked.release();
  }
});
