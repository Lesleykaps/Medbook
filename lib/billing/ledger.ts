import type { PoolClient } from "pg";
import { transaction as serviceTransaction } from "../booking/service-database";
import { transaction } from "../booking/clinic-database";
import { BookingError } from "../booking/operations";
import type { Actor } from "../booking/types";
import {
  billingEvent,
  ownerAccess,
  paymentFields,
  requestKey,
  requireIssuance,
  reviewerAccess,
} from "./access";
import { currentSubscription, plansFor, rollTerm } from "./subscriptions";
import { billingUsage } from "./entitlements";
import type { Invoice, Proof, Receipt } from "./types";

async function lockedInvoice(c: PoolClient, ws: string, number: string) {
  const {
    rows: [invoice],
  } = await c.query<Invoice>(
    "SELECT * FROM billing_invoices WHERE workspace_id=$1 AND number=$2 FOR UPDATE",
    [ws, number],
  );
  if (!invoice) throw new BookingError("Invoice unavailable.");
  return invoice;
}
export async function requestInvoice(
  actor: Actor,
  version: string,
  key: string,
  acceptedLimits = false,
) {
  requestKey(key);
  return transaction(async (c) => {
    const ws = actor.workspace;
    await ownerAccess(c, actor, true);
    const {
      rows: [prior],
    } = await c.query<Invoice>(
      `SELECT i.* FROM billing_invoice_requests r JOIN billing_invoices i
      ON (i.workspace_id,i.number)=(r.workspace_id,r.invoice_number) WHERE r.workspace_id=$1 AND r.request_key=$2`,
      [ws, key],
    );
    if (prior) {
      if (prior.plan_version !== version)
        throw new BookingError("Refresh the invoice form to change plan.");
      return prior.number;
    }
    requireIssuance();
    await rollTerm(c, ws);
    const sub = await currentSubscription(c, ws);
    if (!sub)
      throw new BookingError(
        "Enroll this practice before requesting an invoice.",
      );
    if (sub.status === "suspended")
      throw new BookingError(
        "Finance must restore the subscription before issuing another invoice.",
      );
    if (
      sub.next_plan_version ||
      (sub.cancel_at_end && sub.status !== "cancelled")
    )
      throw new BookingError(
        "Review your scheduled change before requesting another term.",
      );
    const {
      rows: [open],
    } = await c.query<Invoice>(
      "SELECT * FROM billing_invoices WHERE workspace_id=$1 AND status='open'",
      [ws],
    );
    if (open) {
      if (open.plan_version !== version)
        throw new BookingError(
          "Finish or withdraw the open invoice before requesting a different plan.",
        );
      await c.query("INSERT INTO billing_invoice_requests VALUES($1,$2,$3)", [
        ws,
        key,
        open.number,
      ]);
      return open.number;
    }
    const plan = (await plansFor(c, ws)).find((p) => p.id === version);
    if (!plan?.amount_cents)
      throw new BookingError("Choose an available paid monthly plan.");
    const usage = await billingUsage(c, ws);
    if (
      !acceptedLimits &&
      ((plan.seat_limit !== null && usage.seats > plan.seat_limit) ||
        (plan.branch_limit !== null && usage.branches > plan.branch_limit))
    )
      throw new BookingError(
        "This plan has less capacity than the practice uses. Acknowledge the limits to continue. Existing staff and branches keep their records.",
      );
    const {
      rows: [issued],
    } = await c.query<Invoice>(
      `INSERT INTO billing_invoices(workspace_id,plan_version,issued_by,bill_to,total_cents,currency,request_key)
      SELECT $1,$2,$3,coalesce(s.billing_name,'Practice account'),$4,$5,$6 FROM practice_subscriptions s WHERE s.workspace_id=$1 RETURNING *`,
      [ws, plan.id, actor.account, plan.amount_cents, plan.currency, key],
    );
    await c.query(
      "INSERT INTO billing_invoice_items(invoice_number,line,description,quantity,unit_cents) VALUES($1,1,$2,1,$3)",
      [issued.number, plan.name + " subscription · 1 month", plan.amount_cents],
    );
    await c.query("INSERT INTO billing_invoice_requests VALUES($1,$2,$3)", [
      ws,
      key,
      issued.number,
    ]);
    await billingEvent(
      c,
      actor,
      ws,
      "invoice_issued",
      issued.number,
      "owner_selected_plan",
    );
    return issued.number;
  });
}
export async function withdrawInvoice(actor: Actor, number: string) {
  return transaction(async (c) => {
    await ownerAccess(c, actor, true);
    const invoice = await lockedInvoice(c, actor.workspace, number);
    if (invoice.status === "void") return;
    if (invoice.status !== "open")
      throw new BookingError(
        "A settled invoice stays in your billing history.",
      );
    if (
      (
        await c.query(
          "SELECT FROM billing_proofs WHERE invoice_number=$1 AND status='pending'",
          [number],
        )
      ).rowCount
    )
      throw new BookingError(
        "Finance is checking a payment. Wait for the decision before withdrawing this invoice.",
      );
    await c.query("UPDATE billing_invoices SET status='void' WHERE number=$1", [
      number,
    ]);
    await billingEvent(
      c,
      actor,
      actor.workspace,
      "invoice_withdrawn",
      number,
      "owner_withdrawal",
    );
  });
}
export type PaymentInput = {
  reference: string;
  amount: string;
  currency: string;
};
export async function submitProof(
  actor: Actor,
  number: string,
  method: string,
  input: PaymentInput,
  key: string,
) {
  requestKey(key);
  const { ref, cents, currency } = paymentFields(
    input.reference,
    input.amount,
    input.currency,
  );
  if (method !== "bank" && method !== "mobile")
    throw new BookingError("Choose the transfer method.");
  return transaction(async (c) => {
    const ws = actor.workspace;
    await ownerAccess(c, actor, true);
    const invoice = await lockedInvoice(c, ws, number);
    const {
      rows: [prior],
    } = await c.query<Proof>(
      "SELECT * FROM billing_proofs WHERE workspace_id=$1 AND request_key=$2",
      [ws, key],
    );
    if (prior) {
      if (
        prior.invoice_number !== number ||
        prior.method !== method ||
        prior.amount_cents !== cents ||
        prior.currency !== currency ||
        prior.payment_reference !== ref
      )
        throw new BookingError(
          "Reload the invoice before submitting different details.",
        );
      return prior.status;
    }
    if (invoice.status !== "open")
      throw new BookingError("This invoice is closed.");
    if (
      (
        await c.query(
          "SELECT FROM billing_proofs WHERE invoice_number=$1 AND status='pending'",
          [number],
        )
      ).rowCount
    )
      throw new BookingError(
        "Finance is already reviewing a payment for this invoice.",
      );
    const match =
      invoice.total_cents === cents && invoice.currency === currency;
    await c.query(
      `INSERT INTO billing_proofs(workspace_id,invoice_number,submitted_by,request_key,method,payment_reference,amount_cents,currency,status,reason)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [
        ws,
        number,
        actor.account,
        key,
        method,
        ref,
        cents,
        currency,
        match ? "pending" : "exception",
        match ? null : "amount_currency",
      ],
    );
    await billingEvent(
      c,
      actor,
      ws,
      "payment_submitted",
      number,
      match ? "owner_reference" : "amount_currency",
      match ? "pending" : "exception",
    );
    return match ? "pending" : "exception";
  });
}
export async function verifyPayment(
  actor: Actor,
  ws: string,
  number: string,
  proofId: string,
  observed: PaymentInput & { method: string },
  client?: PoolClient,
) {
  const input = paymentFields(
    observed.reference,
    observed.amount,
    observed.currency,
  );
  if (!["bank", "mobile"].includes(observed.method))
    throw new BookingError("Choose the source of the independent statement.");
  requestKey(proofId);
  const settle = async (c: PoolClient) => {
    await reviewerAccess(c, actor, ws, true);
    const invoice = await lockedInvoice(c, ws, number);
    const {
      rows: [proof],
    } = await c.query<Proof>(
      "SELECT * FROM billing_proofs WHERE workspace_id=$1 AND invoice_number=$2 AND id=$3 FOR UPDATE",
      [ws, number, proofId],
    );
    if (!proof) throw new BookingError("Payment submission unavailable.");
    if (proof.status === "verified" && invoice.status === "paid") {
      if (
        proof.method === observed.method &&
        proof.payment_reference === input.ref &&
        proof.amount_cents === input.cents &&
        proof.currency === input.currency
      )
        return "verified";
      const check = await c.query(
        `INSERT INTO billing_checks(proof_id,reviewer_workspace,reviewer_account,observed_reference,observed_cents,observed_currency,observed_method,outcome)
        VALUES($1,$2,$3,$4,$5,$6,$7,'settled_discrepancy') ON CONFLICT DO NOTHING`,
        [
          proofId,
          actor.workspace,
          actor.account,
          input.ref,
          input.cents,
          input.currency,
          observed.method,
        ],
      );
      if (check.rowCount)
        await billingEvent(
          c,
          actor,
          ws,
          "payment_reviewed",
          number,
          "settled_discrepancy",
          "exception",
        );
      return "settled_discrepancy";
    }
    if (invoice.status !== "open" || proof.status !== "pending")
      throw new BookingError(
        "This submission has already been reviewed. Reload the queue.",
      );
    await rollTerm(c, ws);
    const sub = await currentSubscription(c, ws);
    if (!sub || sub.status === "suspended" || sub.next_plan_version)
      throw new BookingError(
        "Resolve the practice’s scheduled term or suspension before applying a payment.",
      );
    let reason: string | null = null;
    if (
      proof.method !== observed.method ||
      proof.payment_reference !== input.ref ||
      proof.amount_cents !== input.cents ||
      proof.currency !== input.currency ||
      invoice.total_cents !== input.cents ||
      invoice.currency !== input.currency
    )
      reason = "statement_mismatch";
    if (!reason) {
      // A verified purchase during a trial starts paid access now. A paid renewal
      // purchased early starts when the already-paid term ends.
      const {
        rows: [receipt],
      } = await c.query<Receipt>(
        `WITH coverage AS (
        SELECT CASE WHEN term_kind='active' AND period_end>statement_timestamp() THEN period_end ELSE statement_timestamp() END starts
        FROM practice_subscriptions WHERE workspace_id=$1)
        INSERT INTO billing_receipts(workspace_id,invoice_number,proof_id,reviewer_workspace,reviewer_account,
          method,payment_reference,amount_cents,currency,covers_from,covers_until)
        SELECT $1,$2,$3,$4,$5,$6,$7,$8,$9,starts,((starts AT TIME ZONE 'Africa/Harare')+interval '1 month') AT TIME ZONE 'Africa/Harare' FROM coverage
        ON CONFLICT(method,payment_reference) DO NOTHING RETURNING *`,
        [
          ws,
          number,
          proofId,
          actor.workspace,
          actor.account,
          proof.method,
          input.ref,
          input.cents,
          input.currency,
        ],
      );
      if (!receipt) reason = "reference_used";
      else {
        await c.query(
          `UPDATE practice_subscriptions s SET
          plan_version=CASE WHEN r.covers_from<=statement_timestamp() THEN $2 ELSE s.plan_version END,
          term_kind=CASE WHEN r.covers_from<=statement_timestamp() THEN 'active' ELSE s.term_kind END,
          period_start=CASE WHEN r.covers_from<=statement_timestamp() THEN r.covers_from ELSE s.period_start END,
          period_end=CASE WHEN r.covers_from<=statement_timestamp() THEN r.covers_until ELSE s.period_end END,
          next_plan_version=CASE WHEN r.covers_from>statement_timestamp() THEN $2 END,
          next_start=CASE WHEN r.covers_from>statement_timestamp() THEN r.covers_from END,
          next_end=CASE WHEN r.covers_from>statement_timestamp() THEN r.covers_until END,
          cancel_at_end=false,revision=s.revision+1 FROM billing_receipts r
          WHERE s.workspace_id=$1 AND r.workspace_id=s.workspace_id AND r.number=$3`,
          [ws, invoice.plan_version, receipt.number],
        );
        await c.query(
          "UPDATE billing_invoices SET status='paid' WHERE number=$1",
          [number],
        );
      }
    }
    await c.query(
      "INSERT INTO billing_checks(proof_id,reviewer_workspace,reviewer_account,observed_reference,observed_cents,observed_currency,outcome,observed_method) VALUES($1,$2,$3,$4,$5,$6,$7,$8)",
      [
        proofId,
        actor.workspace,
        actor.account,
        input.ref,
        input.cents,
        input.currency,
        reason ?? "verified",
        observed.method,
      ],
    );
    await c.query("UPDATE billing_proofs SET status=$2,reason=$3 WHERE id=$1", [
      proofId,
      reason ? "exception" : "verified",
      reason,
    ]);
    await billingEvent(
      c,
      actor,
      ws,
      "payment_reviewed",
      number,
      reason ?? "independent_statement",
      reason ? "exception" : "verified",
    );
    return reason ? "exception" : "verified";
  };
  return client ? settle(client) : serviceTransaction(settle);
}
