import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { closePool, db, transaction } from "../lib/booking/database";
import { provisionClinic } from "../lib/booking/provision";
import {
  actorFor,
  book,
  cancel,
  directoryFor,
  newPreview,
  reschedule,
  slotsFor,
  visitsFor,
} from "../lib/booking/store";
import {
  activateAccount,
  resetAccountPassword,
  signInAccount,
  tokenDigest,
} from "../lib/booking/identity";
import {
  issueIdentityLink,
  verifyPatientEmail,
} from "../lib/booking/identity-mail";
import {
  advanceDataRequest,
  changeHistory,
  dataRequests,
  endOtherSessions,
  ownConsentHistory,
  preferencesFor,
  savePreferences,
  submitDataRequest,
} from "../lib/booking/patient-account";
import { bookWithPayment } from "../lib/payments/service";
import { withinChangeWindow } from "../lib/booking/change-policy";
import type { Actor } from "../lib/booking/types";
import roster from "../scripts/pilot-clinic.example.json";
after(closePool);
test("patients get the full stated notice period and cannot change a visit after it starts", () => {
  const start = "2026-12-01T10:00:00.000Z";
  assert.ok(withinChangeWindow(start, 120, "2026-12-01T08:00:00.000Z"));
  assert.equal(withinChangeWindow(start, 120, "2026-12-01T08:00:00.001Z"), false);
  assert.equal(withinChangeWindow(start, 0, start), false);
  assert.equal(withinChangeWindow(start, null, "2026-12-01T06:00:00.000Z"), false);
});

async function setup(move: number | null = 0, cancelNotice = 0) {
  const ws = randomUUID();
  const input = {
    ...roster,
    workspace: ws,
    patientChanges: {
      moveNoticeMinutes: move,
      cancelNoticeMinutes: cancelNotice,
    },
    members: roster.members.map((m) => ({
      ...m,
      email: m.id + "." + ws + "@example.test",
    })),
  };
  const invites = await transaction((c) => provisionClinic(c, input));
  const patient: Actor = {
    workspace: ws,
    account: "patient",
    name: "Patient",
    role: "patient",
    demo: false,
  };
  const doctor: Actor = { ...patient, role: "doctor", account: "clinician" },
    admin: Actor = { ...patient, role: "admin", account: "coordinator" };
  const [profile] = await directoryFor(patient);
  const slots = (
    await slotsFor(patient, profile.doctor_id, profile.visit_type_id)
  ).filter(
    (s) =>
      s.state === "open" && Date.parse(s.starts_at) > Date.now() + 2 * 86400000,
  );
  return {
    ws,
    patient,
    doctor,
    admin,
    profile,
    slots,
    invite: invites.find((m) => m.role === "patient")!,
  };
}
test("concurrent confirmations replay one receipt, payment and notice, including after a price change", async () => {
  const { patient, ws, profile, slots } = await setup();
  const checkout = {
    method: "clinic" as const,
    operationKey: randomUUID(),
    expectedFeeCents: profile.fee_cents,
    expectedPolicy: "0/0",
  };
  const submit = () =>
    bookWithPayment(patient, slots[0].id, profile.slug, checkout);
  const refs = await Promise.all([submit(), submit(), submit()]);
  assert.equal(new Set(refs).size, 1);
  await assert.rejects(
    bookWithPayment(patient, slots[1].id, profile.slug, checkout),
    /details changed/,
  );
  await db().query(
    "UPDATE visit_types SET fee_cents=fee_cents+200,name='Updated service' WHERE workspace_id=$1",
    [ws],
  );
  await db().query(
    "UPDATE clinics SET name='New clinic name',city='New city' WHERE workspace_id=$1",
    [ws],
  );
  assert.equal(await submit(), refs[0]);
  const [v] = await visitsFor(patient, refs[0]);
  assert.equal(v.visit, roster.doctor.visit);
  assert.equal(v.clinic, roster.clinic);
  assert.equal(v.amount_cents, profile.fee_cents);
  assert.equal(v.terms_recorded, true);
  assert.equal(v.notices.filter((n) => n.kind === "confirmation").length, 1);
  assert.equal(
    (await db().query("SELECT 1 FROM payments WHERE workspace_id=$1", [ws]))
      .rowCount,
    1,
  );
  await assert.rejects(
    bookWithPayment(patient, slots[1].id, profile.slug, {
      ...checkout,
      operationKey: randomUUID(),
      expectedFeeCents: profile.fee_cents + 200,
      expectedPolicy: "clinic/0",
    }),
    /rules were updated/,
  );
  assert.equal((await visitsFor(patient)).length, 1);
});
test("a repeated test-wallet booking creates a single payment attempt", async () => {
  const p = (await actorFor(await newPreview()))!,
    [profile] = await directoryFor(p, "dr-tendai-moyo");
  const slot = (
    await slotsFor(p, profile.doctor_id, profile.visit_type_id)
  ).find((s) => s.state === "open")!;
  const options = {
    method: "ecocash" as const,
    scenario: "delayed" as const,
    operationKey: randomUUID(),
    expectedFeeCents: profile.fee_cents,
  };
  const refs = await Promise.all([
    bookWithPayment(p, slot.id, profile.slug, options),
    bookWithPayment(p, slot.id, profile.slug, options),
  ]);
  assert.equal(refs[0], refs[1]);
  assert.equal(
    (
      await db().query(
        "SELECT id FROM payment_attempts WHERE workspace_id=$1 AND reference=$2",
        [p.workspace, refs[0]],
      )
    ).rowCount,
    1,
  );
});
test("patient moves keep the same diary, old time on conflict, fee, history and single set of notices", async () => {
  const { ws, patient, doctor, admin, profile, slots } = await setup();
  const ref = await book(patient, slots[0].id, profile.slug);
  await db().query(
    "INSERT INTO accounts VALUES($1,'other','patient','Other patient')",
    [ws],
  );
  const other = { ...patient, account: "other" };
  const occupied = await book(other, slots[1].id, profile.slug);
  await assert.rejects(
    reschedule(patient, ref, slots[1].id, 1, randomUUID()),
    /reserved/,
  );
  assert.equal(
    (await visitsFor(patient, ref))[0].starts_at,
    slots[0].starts_at,
  );
  assert.deepEqual(await visitsFor(other, ref), []);
  assert.deepEqual(await changeHistory(other, ref), []);
  await assert.rejects(reschedule(other, ref, slots[2].id, 1, randomUUID()));
  await assert.rejects(cancel(other, ref));
  await assert.rejects(reschedule(admin, ref, slots[2].id, 1));
  const key = randomUUID();
  await Promise.all([
    reschedule(patient, ref, slots[2].id, 1, key),
    reschedule(patient, ref, slots[2].id, 1, key),
  ]);
  for (const a of [patient, doctor, admin]) {
    const [v] = await visitsFor(a, ref);
    assert.equal(v.revision, 2);
    assert.equal(v.starts_at, slots[2].starts_at);
    assert.equal(v.payment, "due");
    assert.equal(v.amount_cents, profile.fee_cents);
    assert.equal(v.notices.filter((n) => n.kind === "reschedule").length, 1);
  }
  assert.equal(
    (await changeHistory(patient, ref))[0].previous_time,
    slots[0].starts_at,
  );
  const cancelKey = randomUUID();
  await assert.rejects(cancel(patient, ref, 1, cancelKey));
  await Promise.all([
    cancel(patient, ref, 2, cancelKey),
    cancel(patient, ref, 2, cancelKey),
  ]);
  for (const a of [patient, doctor, admin]) {
    const [v] = await visitsFor(a, ref);
    assert.equal(v.status, "cancelled");
    assert.equal(v.payment, "void");
    assert.equal(v.notices.filter((n) => n.kind === "cancellation").length, 1);
  }
  assert.equal(
    (await slotsFor(patient, profile.doctor_id)).find(
      (s) => s.id === slots[2].id,
    )?.state,
    "open",
  );
  assert.equal((await visitsFor(other, occupied))[0].status, "confirmed");
});
test("recorded notice periods survive clinic edits and historic appointments keep their original cancellation access", async () => {
  const { patient, ws, profile, slots } = await setup(10080, 10080);
  const ref = await book(patient, slots[0].id, profile.slug);
  await db().query(
    "UPDATE clinic_change_policies SET move_notice_minutes=0,cancel_notice_minutes=0 WHERE workspace_id=$1",
    [ws],
  );
  await assert.rejects(
    reschedule(patient, ref, slots[1].id, 1, randomUUID()),
    /Contact the clinic/,
  );
  await assert.rejects(cancel(patient, ref, 1));
  assert.equal((await visitsFor(patient, ref))[0].cancel_notice_minutes, 10080);
  await db().query(
    "DELETE FROM appointment_agreements WHERE workspace_id=$1 AND reference=$2",
    [ws, ref],
  );
  assert.equal((await visitsFor(patient, ref))[0].terms_recorded, false);
  await cancel(patient, ref);
});
test("patient preferences and tracked privacy requests remain scoped and do not erase appointments", async () => {
  const { ws, patient, admin, doctor, slots, profile } = await setup(),
    other = await setup();
  await db().query(
    "UPDATE pilot_logins SET email_verified_at=now() WHERE workspace_id=$1 AND account_id=$2",
    [ws, patient.account],
  );
  await savePreferences(patient, {
    phone: "077 123 4567",
    language: "Shona",
    email: true,
    revision: 0,
  });
  const p = await preferencesFor(patient);
  assert.equal(p.phone, "+263771234567");
  assert.equal(p.language, "Shona");
  assert.equal(p.email_by_default, true);
  await assert.rejects(
    savePreferences(patient, {
      phone: "abc",
      language: "English",
      email: false,
      revision: 1,
    }),
  );
  await assert.rejects(
    savePreferences(patient, {
      phone: "",
      language: "English",
      email: false,
      revision: 0,
    }),
  );
  assert.equal((await ownConsentHistory(patient))[0].enabled, true);
  assert.equal((await preferencesFor(other.patient)).phone, "");
  const ref = await book(patient, slots[0].id, profile.slug);
  await Promise.all([
    submitDataRequest(patient, "deletion"),
    submitDataRequest(patient, "deletion"),
  ]);
  const requests = await dataRequests(admin);
  assert.equal(requests.length, 1);
  assert.equal((await dataRequests(other.admin)).length, 0);
  await assert.rejects(dataRequests(doctor));
  await assert.rejects(
    advanceDataRequest(other.admin, requests[0].id, "received"),
  );
  await advanceDataRequest(admin, requests[0].id, "received");
  assert.equal((await dataRequests(patient))[0].state, "reviewing");
  assert.equal((await visitsFor(patient, ref))[0].reference, ref);
  assert.equal(
    (await visitsFor(doctor, ref))[0].contact_phone,
    "+263771234567",
  );
  assert.equal((await visitsFor(other.doctor, ref)).length, 0);
});
test("verification and recovery links expire, bind to the enrolled patient, resist replay and revoke old sessions", async (t) => {
  const { patient, invite, profile, slots } = await setup();
  const pw = "Fictional password " + randomUUID();
  const session = (await activateAccount(invite.code, pw))!,
    second = (await signInAccount(invite.email, pw))!;
  const env = process.env.MEDBOOK_PATIENT_VERIFICATION;
  process.env.MEDBOOK_PATIENT_VERIFICATION = "required";
  t.after(() => {
    if (env === undefined) delete process.env.MEDBOOK_PATIENT_VERIFICATION;
    else process.env.MEDBOOK_PATIENT_VERIFICATION = env;
  });
  await assert.rejects(book(patient, slots[0].id, profile.slug), /Verify/);
  assert.equal(await issueIdentityLink("reset", "missing@example.test"), null);
  const verify = (await issueIdentityLink("verify", invite.email, patient))!;
  assert.ok(verify);
  assert.equal(await issueIdentityLink("verify", invite.email, patient), null);
  assert.equal(
    await verifyPatientEmail({ ...patient, account: "unknown" }, verify.code),
    false,
  );
  assert.equal(await verifyPatientEmail(patient, verify.code), true);
  assert.equal(await verifyPatientEmail(patient, verify.code), false);
  assert.equal((await preferencesFor(patient)).verified, true);
  await book(patient, slots[0].id, profile.slug);
  await endOtherSessions(patient, session.token);
  assert.ok(await actorFor(session.token));
  assert.equal(await actorFor(second.token), null);
  const expired = (await issueIdentityLink("reset", invite.email))!;
  await db().query(
    "UPDATE patient_identity_links SET expires_at=now()-interval '1 minute',issued_at=now()-interval '2 minutes' WHERE digest=$1",
    [tokenDigest(expired.code)],
  );
  assert.equal(await resetAccountPassword(expired.code, pw), false);
  const reset = (await issueIdentityLink("reset", invite.email))!,
    newPw = "Updated " + pw;
  const results = await Promise.all([
    resetAccountPassword(reset.code, newPw),
    resetAccountPassword(reset.code, newPw),
  ]);
  assert.deepEqual(results.sort(), [false, true]);
  assert.equal(await actorFor(session.token), null);
  assert.equal(await signInAccount(invite.email, pw), null);
  assert.ok(await signInAccount(invite.email, newPw));
});
