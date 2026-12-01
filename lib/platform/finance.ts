import type { PoolClient } from "pg";
import { transaction } from "@/lib/booking/service-database";
import { BookingError } from "@/lib/booking/operations";
import type { Actor } from "@/lib/booking/types";
import { verifyPayment, type PaymentInput } from "@/lib/billing/ledger";
import { changeSuspension } from "@/lib/billing/read";
import { reviewerAccess } from "@/lib/billing/access";
import { assertOperator, platformAudit, type Operator } from "./identity";
import { workspaceScope } from "./operations";

async function ledgerActor(
  c: PoolClient,
  op: Operator,
  ws: string,
): Promise<Actor> {
  const link = (
    await c.query<{ workspace: string; account: string; name: string }>(
      `SELECT a.workspace_id workspace,a.id account,a.name FROM platform_finance_links l
 JOIN accounts a ON (l.reviewer_workspace,l.reviewer_account)=(a.workspace_id,a.id) WHERE l.operator_id=$1 AND a.role='admin' AND a.disabled_at IS NULL FOR SHARE OF l,a`,
      [op.id],
    )
  ).rows[0];
  if (!link)
    throw new BookingError("Your finance identity needs a ledger assignment.");
  const actor: Actor = { ...link, demo: false, role: "admin" };
  await reviewerAccess(c, actor, ws);
  return actor;
}
export async function financeRegister(op: Operator, requested?: string) {
  return transaction(async (c) => {
    const scope = await workspaceScope(c, op, "finance", requested);
    const ws = scope.current.id;
    const status =
      (
        await c.query<{ name: string; status: string; revision: number }>(
          "SELECT name,status,revision FROM billing_subscription_access WHERE workspace_id=$1",
          [ws],
        )
      ).rows[0] ?? null;
    const grants = await c.query<{ may_suspend: boolean }>(
      `SELECT r.may_suspend FROM platform_finance_links l JOIN billing_reviewers r ON
   (l.reviewer_workspace,l.reviewer_account)=(r.reviewer_workspace,r.reviewer_account) JOIN accounts a ON (a.workspace_id,a.id)=(l.reviewer_workspace,l.reviewer_account) AND a.disabled_at IS NULL AND a.role='admin'
   WHERE l.operator_id=$1 AND r.workspace_id=$2`,
      [op.id, ws],
    );
    const totals = (
      await c.query<{
        invoiced: string;
        outstanding: string;
        collected: string;
      }>(
        `SELECT coalesce(sum(total_cents) FILTER(WHERE status<>'void'),0)::text invoiced,
  coalesce(sum(total_cents) FILTER(WHERE status='open'),0)::text outstanding,
  (SELECT coalesce(sum(amount_cents),0)::text FROM billing_receipts WHERE workspace_id=$1) collected FROM billing_invoices WHERE workspace_id=$1`,
        [ws],
      )
    ).rows[0];
    const proofs = await c.query<{
      id: string;
      invoice_number: string;
      amount_cents: number;
      currency: string;
      payment_reference: string;
      method: string;
      status: string;
      reason: string | null;
      submitted_at: Date;
    }>(
      `SELECT id,invoice_number,amount_cents,currency,payment_reference,method,status,reason,submitted_at FROM billing_proofs WHERE workspace_id=$1 AND $2::boolean ORDER BY (status='pending') DESC,submitted_at DESC,id DESC LIMIT 101`,
      [ws, !!grants.rowCount],
    );
    const settled = await c.query<{
      id: string;
      invoice_number: string;
      occurred: Date;
    }>(
      `SELECT k.id::text,p.invoice_number,k.recorded_at occurred FROM billing_checks k JOIN billing_proofs p ON p.id=k.proof_id WHERE p.workspace_id=$1 AND $2::boolean AND k.outcome='settled_discrepancy' ORDER BY k.recorded_at DESC LIMIT 25`,
      [ws, !!grants.rowCount],
    );
    return {
      ...scope,
      status,
      totals,
      linked: !!grants.rowCount,
      maySuspend: !!grants.rows[0]?.may_suspend,
      proofs: proofs.rows.slice(0, 100),
      more: proofs.rows.length > 100,
      discrepancies: settled.rows,
    };
  });
}
export async function reconcile(
  op: Operator,
  ws: string,
  invoice: string,
  proof: string,
  observed: PaymentInput & { method: string },
) {
  return transaction(async (c) => {
    await assertOperator(c, op, "finance", ws, true);
    const actor = await ledgerActor(c, op, ws);
    const status = await verifyPayment(actor, ws, invoice, proof, observed, c);
    const auditId = await platformAudit(c, {
      operatorId: op.id,
      workspace: ws,
      action: "finance.reconciled",
      target: invoice,
      reason: status,
    });
    return { status, auditId };
  });
}
export async function changeAccountStanding(
  op: Operator,
  ws: string,
  suspend: boolean,
  version: number,
  reason: string,
) {
  return transaction(async (c) => {
    await assertOperator(c, op, "finance", ws, true);
    const actor = await ledgerActor(c, op, ws);
    await changeSuspension(actor, ws, suspend, version, reason, c);
    return platformAudit(c, {
      operatorId: op.id,
      workspace: ws,
      action: suspend ? "finance.suspended" : "finance.restored",
      reason,
    });
  });
}
