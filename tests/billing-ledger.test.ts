import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test, { after } from "node:test";
import { closePool, db, transaction } from "../lib/booking/database";
import {
  enroll,
  changeTerm,
  currentSubscription,
  plansFor,
} from "../lib/billing/subscriptions";
import {
  requestInvoice,
  submitProof,
  verifyPayment,
  withdrawInvoice,
} from "../lib/billing/ledger";
import {
  invoiceDocument,
  accountBilling,
  financeDesk,
  changeSuspension,
} from "../lib/billing/read";
import type { Actor } from "../lib/booking/types";
after(closePool);
process.env.MEDBOOK_MANUAL_INVOICES = "1";
const input = (reference: string, amount = "60.00", currency = "USD") => ({
  reference,
  amount,
  currency,
  method: "bank",
});
async function fixture() {
  const ws = randomUUID(),
    financeWs = randomUUID();
  const owner: Actor = {
    workspace: ws,
    account: "owner",
    role: "admin",
    name: "Fictional Owner",
    demo: false,
  };
  const reviewer: Actor = {
    ...owner,
    workspace: financeWs,
    account: "reviewer",
  };
  await transaction(async (c) => {
    await c.query("INSERT INTO workspaces(id) VALUES($1),($2)", [
      ws,
      financeWs,
    ]);
    await c.query(
      "INSERT INTO accounts(workspace_id,id,role,name) VALUES ($1,'owner','admin','Fictional Owner'),($1,'manager','admin','Fictional Manager'),($2,'reviewer','admin','Independent reviewer')",
      [ws, financeWs],
    );
    await c.query("INSERT INTO practice_owners VALUES($1,'owner')", [ws]);
    await c.query(
      "INSERT INTO billing_reviewers(reviewer_workspace,reviewer_account,workspace_id,may_suspend) VALUES($1,'reviewer',$2,true)",
      [financeWs, ws],
    );
  });
  return { ws, owner, reviewer, manager: { ...owner, account: "manager" } };
}
async function proof(
  owner: Actor,
  number: string,
  reference: string,
  amount = "60.00",
  currency = "USD",
) {
  const key = randomUUID();
  await submitProof(
    owner,
    number,
    "bank",
    input(reference, amount, currency),
    key,
  );
  return (
    await db().query(
      "SELECT id FROM billing_proofs WHERE workspace_id=$1 AND request_key=$2",
      [owner.workspace, key],
    )
  ).rows[0].id as string;
}

test("the issuer flag, named owner and finance grants restrict each entry point", async () => {
  const x = await fixture(),
    other = await fixture();
  try {
    process.env.MEDBOOK_MANUAL_INVOICES = "0";
    await assert.rejects(enroll(x.owner), /paused/);
    assert.equal((await accountBilling(x.owner)).subscription, null);
  } finally {
    process.env.MEDBOOK_MANUAL_INVOICES = "1";
  }
  await enroll(x.owner);
  const number = await requestInvoice(x.owner, "clinic-1", randomUUID());
  await assert.rejects(
    requestInvoice(x.manager, "clinic-1", randomUUID()),
    /owner/,
  );
  await assert.rejects(invoiceDocument(x.manager, number), /owner/);
  assert.equal(await invoiceDocument(other.owner, number), null);
  await assert.rejects(financeDesk(x.owner), /Finance/);
  const ref = "TEST-" + randomUUID(),
    id = await proof(x.owner, number, ref);
  await assert.rejects(
    verifyPayment(x.owner, x.ws, number, id, input(ref)),
    /Finance/,
  );
  await assert.rejects(
    verifyPayment(other.reviewer, x.ws, number, id, input(ref)),
    /Finance/,
  );
  await db().query("DELETE FROM billing_reviewers WHERE workspace_id=$1", [
    x.ws,
  ]);
  await assert.rejects(
    verifyPayment(x.reviewer, x.ws, number, id, input(ref)),
    /Finance/,
  );
  assert.equal((await invoiceDocument(x.owner, number))?.receipt, null);
});
test("incorrect transfers stay open, concurrent settlement is exactly once, and invoice request aliases survive settlement", async () => {
  const x = await fixture();
  await enroll(x.owner);
  const keys = [randomUUID(), randomUUID()];
  const numbers = await Promise.all(
    keys.map((k) => requestInvoice(x.owner, "clinic-1", k)),
  );
  assert.equal(numbers[0], numbers[1]);
  const number = numbers[0],
    ref = "TEST-" + randomUUID();
  await proof(x.owner, number, ref, "59.99");
  assert.equal(
    (await invoiceDocument(x.owner, number))?.proofs[0].status,
    "exception",
  );
  const wrong = await proof(x.owner, number, ref);
  assert.equal(
    await verifyPayment(
      x.reviewer,
      x.ws,
      number,
      wrong,
      input(ref, "60.00", "ZWG"),
    ),
    "exception",
  );
  assert.equal((await invoiceDocument(x.owner, number))?.receipt, null);
  const id = await proof(x.owner, number, ref);
  await assert.rejects(withdrawInvoice(x.owner, number), /checking/);
  const settled = await Promise.all(
    [1, 2].map(() => verifyPayment(x.reviewer, x.ws, number, id, input(ref))),
  );
  assert.deepEqual(settled, ["verified", "verified"]);
  for (const key of keys)
    assert.equal(await requestInvoice(x.owner, "clinic-1", key), number);
  const doc = await invoiceDocument(x.owner, number);
  assert.equal(doc?.receipt?.amount_cents, 6000);
  assert.equal(doc?.invoice.status, "paid");
  assert.equal(
    await verifyPayment(x.reviewer, x.ws, number, id, input(ref, "10.00")),
    "settled_discrepancy",
  );
  assert.equal((await currentSubscription(db(), x.ws))?.status, "active");
  assert.equal(
    (
      await db().query(
        "SELECT count(*)::int n FROM billing_checks WHERE proof_id=$1 AND outcome='verified'",
        [id],
      )
    ).rows[0].n,
    1,
  );
  await assert.rejects(
    db().query(
      "UPDATE billing_invoice_items SET unit_cents=1 WHERE invoice_number=$1",
      [number],
    ),
    /immutable/i,
  );
  await assert.rejects(
    db().query("DELETE FROM billing_receipts WHERE invoice_number=$1", [
      number,
    ]),
    /immutable/i,
  );
  const next = await requestInvoice(x.owner, "clinic-1", randomUUID());
  const reused = await proof(x.owner, next, ref);
  assert.equal(
    await verifyPayment(x.reviewer, x.ws, next, reused, input(ref)),
    "exception",
  );
  assert.equal((await invoiceDocument(x.owner, next))?.receipt, null);
});
test("one transfer presented by two practices concurrently pays just one invoice while new issuance is paused", async () => {
  const clinics = await Promise.all([fixture(), fixture()]);
  const reference = "BANK-" + randomUUID();
  const requests = await Promise.all(
    clinics.map(async (x) => {
      await enroll(
        x.owner,
        "Fictional registered practice " + x.ws.slice(0, 8),
      );
      const number = await requestInvoice(x.owner, "clinic-1", randomUUID());
      const id = await proof(x.owner, number, reference);
      return { ...x, number, id };
    }),
  );
  try {
    process.env.MEDBOOK_MANUAL_INVOICES = "0";
    const decisions = await Promise.all(
      requests.map((r) =>
        verifyPayment(r.reviewer, r.ws, r.number, r.id, input(reference)),
      ),
    );
    assert.deepEqual(decisions.sort(), ["exception", "verified"]);
    const visible = await Promise.all(
      requests.map((r) => invoiceDocument(r.owner, r.number)),
    );
    assert.equal(visible.filter((d) => d?.receipt).length, 1);
    assert.equal(visible.filter((d) => d?.invoice.status === "open").length, 1);
    assert.equal(
      (
        await db().query(
          "SELECT count(*)::int n FROM billing_receipts WHERE method='bank' AND payment_reference=$1",
          [reference.toUpperCase()],
        )
      ).rows[0].n,
      1,
    );
  } finally {
    process.env.MEDBOOK_MANUAL_INVOICES = "1";
  }
});

test("a prepaid term starts at the old boundary, cancellation honors it, and read access survives suspension", async () => {
  const x = await fixture();
  await enroll(x.owner);
  const issueAndVerify = async (plan: string, amount: string) => {
    const number = await requestInvoice(x.owner, plan, randomUUID()),
      ref = "TEST-" + randomUUID();
    const id = await proof(x.owner, number, ref, amount);
    await verifyPayment(x.reviewer, x.ws, number, id, input(ref, amount));
    return (await invoiceDocument(x.owner, number))!.receipt!;
  };
  const first = await issueAndVerify("clinic-1", "60.00"),
    second = await issueAndVerify("professional-1", "20.00");
  assert.equal(
    first.covers_until.toISOString(),
    second.covers_from.toISOString(),
  );
  let sub = (await currentSubscription(db(), x.ws))!;
  assert.equal(sub.name, "Clinic");
  assert.equal(sub.next_name, "Professional");
  await changeTerm(x.owner, "cancel", sub.revision, true);
  sub = (await currentSubscription(db(), x.ws))!;
  assert.equal(sub.cancel_at_end, true);
  assert.equal(sub.next_end!.toISOString(), second.covers_until.toISOString());
  await assert.rejects(
    changeTerm(x.owner, "resume", sub.revision - 1, true),
    /changed/,
  );
  await changeTerm(x.owner, "resume", sub.revision, true);
  sub = (await currentSubscription(db(), x.ws))!;
  await changeSuspension(
    x.reviewer,
    x.ws,
    true,
    sub.revision,
    "account_review",
  );
  sub = (await currentSubscription(db(), x.ws))!;
  assert.equal(sub.status, "suspended");
  assert.ok((await invoiceDocument(x.owner, first.invoice_number))?.receipt);
  await changeSuspension(
    x.reviewer,
    x.ws,
    false,
    sub.revision,
    "review_completed",
  );
  assert.equal(
    (await currentSubscription(db(), x.ws))?.next_name,
    "Professional",
  );
});
test("existing plan and invoice prices stay pinned when the catalog publishes a new version", async () => {
  const x = await fixture();
  await enroll(x.owner);
  // A transaction-local catalog change avoids modifying other test workspaces.
  const c = await db().connect();
  try {
    await c.query("BEGIN");
    const version = "clinic-" + randomUUID();
    await c.query(
      `INSERT INTO billing_plan_versions SELECT $1,code,99999,name,7500,currency,interval_months,seat_limit,branch_limit,reception_enabled FROM billing_plan_versions WHERE id='clinic-1'`,
      [version],
    );
    await c.query(
      "UPDATE billing_plan_catalog SET plan_version=$1 WHERE code='clinic'",
      [version],
    );
    assert.equal(
      (await plansFor(c, x.ws)).find((p) => p.code === "clinic")?.amount_cents,
      6000,
    );
    assert.equal(
      (await plansFor(c, randomUUID())).find((p) => p.code === "clinic")
        ?.amount_cents,
      7500,
    );
    await assert.rejects(
      c.query(
        "UPDATE billing_plan_versions SET amount_cents=1 WHERE id='clinic-1'",
      ),
      /immutable/i,
    );
  } finally {
    await c.query("ROLLBACK");
    c.release();
  }
});
