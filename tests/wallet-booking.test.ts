import assert from "node:assert/strict";
import { after, test } from "node:test";
import { Pool } from "pg";
import {
  actorFor,
  cancel,
  changePreviewRole,
  closePool,
  newPreview,
  visitsFor,
  workspaceFor,
} from "../lib/booking/store";
import {
  bookWithPayment,
  refreshWalletPayment,
  retryWalletPayment,
  walletModeFor,
} from "../lib/payments/service";
import type { Actor, TestScenario } from "../lib/booking/types";

const sql = new Pool({ connectionString: process.env.DATABASE_URL });
after(async () => {
  await closePool();
  await sql.end();
});

async function setup() {
  const token = await newPreview();
  const patient = (await actorFor(token))!;
  const [slot] = (await workspaceFor(patient)).slots.filter(
    (s) => s.state === "open",
  );
  return { token, patient, slot };
}

async function visitFor(actor: Actor, reference: string) {
  const visit = (await visitsFor(actor)).find((v) => v.reference === reference);
  assert.ok(visit, "expected an accessible appointment");
  return visit;
}

async function elapse(attempt: string | null, seconds: number) {
  assert.ok(attempt);
  await sql.query(
    "UPDATE payment_attempts SET created_at = now() - make_interval(secs => $2), last_checked_at = NULL WHERE id = $1",
    [attempt, seconds],
  );
}

test("both wallets share one booking, use the server fee, and settle in all three views", async () => {
  for (const method of ["ecocash", "onemoney"] as const) {
    const { token, patient, slot } = await setup();
    const ref = await bookWithPayment(patient, slot.id, "dr-tendai-moyo", {
      method,
      scenario: "delayed",
    });
    const visit = await visitFor(patient, ref);
    assert.equal(visit.amount_cents, 3500);
    assert.equal(visit.payment_method, method);
    assert.equal(visit.payment_mode, "simulator");
    assert.equal(visit.payment, "pending");
    assert.equal(visit.status, "awaiting_payment");
    assert.deepEqual(visit.notices, []);
    assert.equal(await refreshWalletPayment(patient, ref), "pending");
    await changePreviewRole(token, "doctor", ref);
    const doctor = (await actorFor(token))!;
    await elapse(visit.payment_attempt, 31);
    assert.equal((await visitFor(doctor, ref)).payment, "paid");
    assert.equal(await refreshWalletPayment(doctor, ref), "paid");
    await changePreviewRole(token, "admin", ref);
    const admin = (await actorFor(token))!;
    const notices = (await visitFor(patient, ref)).notices;
    assert.equal(notices.filter((n) => n.kind === "confirmation").length, 1);
    for (const actor of [doctor, admin, patient]) {
      assert.deepEqual(await visitFor(actor, ref), {
        ...visit,
        payment: "paid",
        status: "confirmed",
        notices,
      });
    }
    await cancel(patient, ref);
    assert.equal((await visitFor(patient, ref)).payment, "paid");
    assert.equal((await visitFor(admin, ref)).status, "cancelled");
  }
});

test("a declined wallet can retry the same appointment only once per failed attempt", async () => {
  const { slot, patient } = await setup();
  const ref = await bookWithPayment(patient, slot.id, "dr-tendai-moyo", {
    method: "ecocash",
    scenario: "insufficient",
  });
  const declined = await visitFor(patient, ref);
  assert.ok(declined.payment_attempt);
  assert.equal(declined.payment, "failed");
  assert.equal(declined.status, "awaiting_payment");
  await Promise.allSettled([
    retryWalletPayment(patient, ref, "success", declined.payment_attempt),
    retryWalletPayment(patient, ref, "success", declined.payment_attempt),
  ]);
  const retry = await visitFor(patient, ref);
  assert.equal(retry.payment, "pending");
  assert.notEqual(retry.payment_attempt, declined.payment_attempt);
  assert.equal(retry.slot_id, declined.slot_id);
  assert.equal(retry.hold_until, declined.hold_until);
  assert.deepEqual(retry.notices, []);
  const { rows } = await sql.query(
    "SELECT count(*)::int AS attempts FROM payment_attempts WHERE workspace_id=$1 AND reference=$2",
    [patient.workspace, ref],
  );
  assert.equal(rows[0].attempts, 2);
  await elapse(retry.payment_attempt, 7);
  assert.equal(await refreshWalletPayment(patient, ref), "paid");
});

test("a cancelled wallet outcome is distinct from a cancelled appointment and foreign records are inaccessible", async () => {
  const { slot, patient, token } = await setup();
  const other = (await setup()).patient;
  const ref = await bookWithPayment(patient, slot.id, "dr-tendai-moyo", {
    method: "onemoney",
    scenario: "cancelled",
  });
  const visit = await visitFor(patient, ref);
  assert.ok(visit.payment_attempt);
  await assert.rejects(refreshWalletPayment(other, ref));
  await assert.rejects(
    refreshWalletPayment({ ...patient, role: "doctor", account: "d2" }, ref),
  );
  await elapse(visit.payment_attempt, 32);
  assert.equal(await refreshWalletPayment(patient, ref), "failed");
  assert.equal((await visitFor(patient, ref)).status, "awaiting_payment");
  await changePreviewRole(token, "admin", ref);
  await assert.rejects(
    retryWalletPayment(
      (await actorFor(token))!,
      ref,
      "success",
      visit.payment_attempt,
    ),
  );
  await assert.rejects(
    retryWalletPayment(other, ref, "success", visit.payment_attempt),
  );
  await cancel(patient, ref);
  assert.equal((await visitFor(patient, ref)).payment, "failed");
  await assert.rejects(
    retryWalletPayment(patient, ref, "success", visit.payment_attempt),
  );
});

test("wallet simulation requires a local demo and validates checkout before reserving a slot", async (t) => {
  const { slot, patient } = await setup();
  assert.equal(walletModeFor(patient), "simulator");
  assert.equal(walletModeFor({ ...patient, demo: false }), "unavailable");
  const oldMode = process.env.PAYNOW_MODE;
  t.after(() => {
    if (oldMode === undefined) delete process.env.PAYNOW_MODE;
    else process.env.PAYNOW_MODE = oldMode;
  });
  process.env.PAYNOW_MODE = "simulator";
  assert.equal(walletModeFor(patient), "simulator");
  assert.equal(walletModeFor({ ...patient, demo: false }), "unavailable");
  await assert.rejects(
    bookWithPayment(patient, slot.id, "dr-tendai-moyo", {
      method: "ecocash",
      scenario: "invalid" as TestScenario,
    }),
  );
  const clinic = await bookWithPayment(patient, slot.id, "dr-tendai-moyo", {
    method: "clinic",
  });
  const visit = await visitFor(patient, clinic);
  assert.equal(visit.payment, "due");
  assert.equal(visit.payment_mode, "clinic");
  assert.equal(visit.payment_method, "clinic");
  assert.equal(visit.payment_attempt, null);
});
