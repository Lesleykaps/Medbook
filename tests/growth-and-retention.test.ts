import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { closePool, transaction as seed } from "../lib/booking/database";
import {
  db as scoped,
  withClinicSession,
} from "../lib/booking/clinic-database";
import { newSession } from "../lib/booking/identity";
import { actorFor, book, visitsFor } from "../lib/booking/store";
import {
  advanceDataRequest,
  dataRequests,
  submitDataRequest,
} from "../lib/booking/patient-account";
import {
  joinWaitlist,
  leaveWaitlist,
  waitlistFor,
} from "../lib/booking/waitlist";
import {
  consultationStatement,
  recordConsultationEntry,
} from "../lib/practice/consultation-ledger";
import { exportPatientDiary } from "../lib/booking/patient-export";
import { practiceReport } from "../lib/practice/reports";
import { registrationClinic } from "./fixtures/registration-clinic";
import type { Actor, Role } from "../lib/booking/types";
after(closePool);
async function signed(workspace: string, account: string, role: Role) {
  const { token } = await seed((c) =>
    newSession(c, { workspace_id: workspace, account_id: account, role }),
  );
  const actor = (await actorFor(token))!;
  return {
    actor,
    run: <T>(fn: (actor: Actor) => Promise<T>) =>
      withClinicSession(token, () => fn(actor)),
  };
}
test("clinic waitlists, cash receipts and privacy holds use real isolated patient and staff sessions", async (t) => {
  const old = [
    process.env.MEDBOOK_WAITLIST,
    process.env.MEDBOOK_CONSULTATION_LEDGER,
    process.env.MEDBOOK_PRACTICE_REPORTS,
  ];
  const flags = [
    "MEDBOOK_WAITLIST",
    "MEDBOOK_CONSULTATION_LEDGER",
    "MEDBOOK_PRACTICE_REPORTS",
  ];
  for (const key of flags) process.env[key] = "1";
  t.after(() =>
    flags.forEach((key, i) => {
      if (old[i] === undefined) delete process.env[key];
      else process.env[key] = old[i];
    }),
  );
  const [north, south] = await Promise.all([
    registrationClinic("Fictional North", "Dr North"),
    registrationClinic("Fictional South", "Dr South"),
  ]);
  const [patient, admin, second, foreign] = await Promise.all([
    signed(north.workspace, "patient", "patient"),
    signed(north.workspace, "coordinator", "admin"),
    signed(south.workspace, "patient", "patient"),
    signed(south.workspace, "coordinator", "admin"),
  ]);
  const rivalId = "waitlist-patient";
  await seed((c) =>
    c.query(
      "INSERT INTO accounts(workspace_id,id,role,name) VALUES($1,$2,'patient','Fictional second patient')",
      [north.workspace, rivalId],
    ),
  );
  const rival = await signed(north.workspace, rivalId, "patient");
  await patient.run((a) => joinWaitlist(a, "selected-doctor", 7));
  await patient.run((a) => joinWaitlist(a, "selected-doctor", 7));
  await rival.run((a) => joinWaitlist(a, "selected-doctor", 7));
  const offers = await patient.run(waitlistFor);
  assert.equal(offers.length, 1);
  assert.ok(offers[0].slot);
  assert.equal((await rival.run(waitlistFor))[0].slot, offers[0].slot);
  assert.deepEqual(await second.run(waitlistFor), []);
  const slot = offers[0].slot!;
  const bookings = await Promise.allSettled(
    [patient, rival].map((s) => s.run((a) => book(a, slot, "selected-doctor"))),
  );
  assert.equal(bookings.filter((b) => b.status === "fulfilled").length, 1);
  const index = bookings.findIndex((b) => b.status === "fulfilled");
  const { value: ref } = bookings[index] as PromiseFulfilledResult<string>;
  const winner = [patient, rival][index],
    loser = [rival, patient][index];
  assert.deepEqual(await winner.run(waitlistFor), []);
  const rest = await loser.run(waitlistFor);
  assert.notEqual(rest[0].slot, slot);
  await loser.run((a) =>
    leaveWaitlist(a, rest[0].doctor_id, rest[0].service_id),
  );
  assert.deepEqual(await loser.run(waitlistFor), []);
  const fee = (await winner.run((a) => visitsFor(a, ref)))[0].amount_cents;
  const key = randomUUID(),
    collect = () =>
      admin.run((a) =>
        recordConsultationEntry(
          a,
          ref,
          key,
          "collection",
          "1.00",
          "at_practice",
        ),
      );
  const receipt = await collect();
  assert.equal(await collect(), receipt);
  await assert.rejects(
    admin.run((a) =>
      recordConsultationEntry(a, ref, key, "collection", "2.00", "at_practice"),
    ),
  );
  await assert.rejects(
    foreign.run((a) =>
      recordConsultationEntry(
        a,
        ref,
        randomUUID(),
        "collection",
        "1",
        "at_practice",
      ),
    ),
  );
  await assert.rejects(
    patient.run((a) =>
      recordConsultationEntry(
        a,
        ref,
        randomUUID(),
        "collection",
        "1",
        "at_practice",
      ),
    ),
  );
  assert.deepEqual(await foreign.run((a) => consultationStatement(a, ref)), []);
  assert.deepEqual(await loser.run((a) => consultationStatement(a, ref)), []);
  await admin.run((a) =>
    recordConsultationEntry(
      a,
      ref,
      randomUUID(),
      "collection",
      ((fee - 100) / 100).toFixed(2),
      "at_practice",
    ),
  );
  assert.equal((await winner.run((a) => visitsFor(a, ref)))[0].payment, "paid");
  await admin.run((a) =>
    recordConsultationEntry(
      a,
      ref,
      randomUUID(),
      "refund",
      "0.50",
      "returned_payment",
    ),
  );
  assert.equal((await winner.run((a) => visitsFor(a, ref)))[0].payment, "due");
  assert.equal(
    (await winner.run((a) => consultationStatement(a, ref))).length,
    3,
  );
  await assert.rejects(
    admin.run((a) =>
      recordConsultationEntry(
        a,
        ref,
        randomUUID(),
        "refund",
        "99999",
        "returned_payment",
      ),
    ),
  );
  await assert.rejects(winner.run((a) => practiceReport(a, 30)));
  assert.equal(
    (await foreign.run((a) => practiceReport(a, 30))).activity.length,
    0,
  );
  await winner.run((a) => submitDataRequest(a, "export"));
  const [exportRequest] = await winner.run(dataRequests);
  assert.equal(
    (await winner.run((a) => exportPatientDiary(a, exportRequest.id))).visits[0]
      .reference,
    ref,
  );
  await assert.rejects(
    second.run((a) => exportPatientDiary(a, exportRequest.id)),
  );
  await assert.rejects(
    loser.run((a) => exportPatientDiary(a, exportRequest.id)),
  );
  await winner.run((a) => submitDataRequest(a, "deletion"));
  const [request] = await admin.run(dataRequests);
  await admin.run((a) => advanceDataRequest(a, request.id, "received"));
  const date = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
  await admin.run((a) =>
    advanceDataRequest(a, request.id, "reviewing", {
      action: "hold",
      reason: "diary_retention",
      reviewOn: date,
      revision: 1,
    }),
  );
  assert.equal((await winner.run(dataRequests))[0].review_on, date);
  assert.deepEqual(await foreign.run(dataRequests), []);
  await assert.rejects(
    admin.run((a) =>
      advanceDataRequest(a, request.id, "reviewing", {
        action: "close",
        outcome: "deletion_handled",
      }),
    ),
  );
  await assert.rejects(
    seed((c) =>
      c.query(
        "DELETE FROM appointments WHERE workspace_id=$1 AND reference=$2",
        [north.workspace, ref],
      ),
    ),
    /retaining/,
  );
  await admin.run((a) =>
    advanceDataRequest(a, request.id, "reviewing", {
      action: "release",
      revision: 2,
    }),
  );
  await admin.run((a) =>
    advanceDataRequest(a, request.id, "reviewing", {
      action: "close",
      outcome: "deletion_handled",
      revision: 3,
    }),
  );
  assert.equal((await winner.run(dataRequests))[0].outcome, "deletion_handled");
  assert.equal(
    (
      await winner.run(() =>
        scoped().query(
          "SELECT FROM patient_request_events WHERE request_id=$1",
          [request.id],
        ),
      )
    ).rowCount,
    4,
  );
  assert.equal(
    (
      await foreign.run(() =>
        scoped().query(
          "SELECT FROM patient_request_events WHERE request_id=$1",
          [request.id],
        ),
      )
    ).rowCount,
    0,
  );
});
