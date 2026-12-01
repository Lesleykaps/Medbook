import { transaction } from "../booking/clinic-database";
import { db, transaction as serviceTransaction } from "../booking/service-database";
import type { PoolClient } from "pg";
import { BookingError } from "../booking/operations";
import type { Actor } from "../booking/types";
import {
  BillingAccessError,
  billingEvent,
  ownerAccess,
  reviewerAccess,
} from "./access";
import { billingUsage } from "./entitlements";
import {
  currentSubscription,
  plansFor,
  suggestedBillingName,
} from "./subscriptions";
import type { Invoice, InvoiceItem, Proof, Receipt } from "./types";

export const perPage = 12;
export function pageNumber(value: string | undefined) {
  const n = Number(value);
  return Number.isSafeInteger(n) && n >= 1 ? Math.min(n, 100000) : 1;
}
export async function accountBilling(actor: Actor, page = 1) {
  return transaction(async (c) => {
    await ownerAccess(c, actor);
    const ws = actor.workspace;
    const subscription = await currentSubscription(c, ws);
    const plans = await plansFor(c, ws);
    const usage = await billingUsage(c, ws);
    const history = await c.query<
      Invoice & { proof_status: Proof["status"] | null }
    >(
      `SELECT i.*,p.status proof_status FROM billing_invoices i
        LEFT JOIN LATERAL (SELECT status FROM billing_proofs WHERE invoice_number=i.number ORDER BY submitted_at DESC,id DESC LIMIT 1)p ON true
        WHERE i.workspace_id=$1 ORDER BY i.issued_at DESC,i.number DESC LIMIT $2 OFFSET $3`,
      [ws, perPage + 1, (page - 1) * perPage],
    );
    const open = await c.query<{ number: string }>(
      "SELECT number FROM billing_invoices WHERE workspace_id=$1 AND status='open'",
      [ws],
    );
    const name = subscription ? null : await suggestedBillingName(c, actor);
    return {
      subscription,
      plans,
      usage,
      name,
      invoices: history.rows.slice(0, perPage),
      more: history.rows.length > perPage,
      open: open.rows[0]?.number ?? null,
    };
  }, true);
}
export async function invoiceDocument(actor: Actor, number: string) {
  return transaction(async (c) => {
    await ownerAccess(c, actor);
    const {
      rows: [invoice],
    } = await c.query<Invoice>(
      "SELECT * FROM billing_invoices WHERE workspace_id=$1 AND number=$2",
      [actor.workspace, number],
    );
    if (!invoice) return null;
    const items = await c.query<InvoiceItem>(
      "SELECT description,quantity,unit_cents FROM billing_invoice_items WHERE invoice_number=$1 ORDER BY line",
      [number],
    );
    const proofs = await c.query<Proof>(
      "SELECT * FROM billing_proofs WHERE workspace_id=$1 AND invoice_number=$2 ORDER BY submitted_at DESC,id DESC",
      [actor.workspace, number],
    );
    const receipts = await c.query<Receipt>(
      "SELECT * FROM billing_receipts WHERE workspace_id=$1 AND invoice_number=$2",
      [actor.workspace, number],
    );
    return {
      invoice,
      items: items.rows,
      proofs: proofs.rows,
      receipt: receipts.rows[0] ?? null,
    };
  }, true);
}
type ReviewRow = Proof & {
  bill_to: string;
  total_cents: number;
  invoice_currency: string;
};
type ReviewPractice = {
  workspace_id: string;
  name: string;
  status: string | null;
  may_suspend: boolean;
  revision: number | null;
};
export async function financeDesk(actor: Actor, page = 1) {
  if (actor.demo || actor.role !== "admin")
    throw new BillingAccessError("Finance assignment required.");
  const args = [actor.workspace, actor.account];
  const grants = `FROM billing_reviewers g JOIN accounts a ON (a.workspace_id,a.id)=(g.reviewer_workspace,g.reviewer_account)
    AND a.role='admin' AND a.disabled_at IS NULL`;
  const where = "g.reviewer_workspace=$1 AND g.reviewer_account=$2";
  const practices = await db().query<ReviewPractice>(
    `SELECT g.workspace_id,g.may_suspend,v.status,v.revision,
    coalesce(s.billing_name,'Practice account') name
    ${grants} LEFT JOIN billing_subscription_access v ON v.workspace_id=g.workspace_id
    LEFT JOIN practice_subscriptions s ON s.workspace_id=g.workspace_id WHERE ${where} ORDER BY name`,
    args,
  );
  if (!practices.rowCount)
    throw new BillingAccessError("Finance assignment required.");
  const projection = `SELECT p.*,i.bill_to,i.total_cents,i.currency invoice_currency ${grants}
    JOIN billing_proofs p ON p.workspace_id=g.workspace_id JOIN billing_invoices i ON (i.workspace_id,i.number)=(p.workspace_id,p.invoice_number)
    WHERE ${where}`;
  const [pending, recent, discrepancies] = await Promise.all([
    db().query<ReviewRow>(
      projection +
        " AND p.status='pending' ORDER BY p.submitted_at,p.id LIMIT $3 OFFSET $4",
      [...args, perPage + 1, (page - 1) * perPage],
    ),
    db().query<ReviewRow>(
      projection +
        " AND p.status<>'pending' ORDER BY p.submitted_at DESC,p.id DESC LIMIT 12",
      args,
    ),
    db().query<{
      id: string;
      invoice_number: string;
      recorded_at: Date;
      observed_cents: number;
      observed_currency: string;
    }>(
      `
      SELECT k.id,p.invoice_number,k.recorded_at,k.observed_cents,k.observed_currency ${grants}
      JOIN billing_proofs p ON p.workspace_id=g.workspace_id JOIN billing_checks k ON k.proof_id=p.id
      WHERE ${where} AND k.outcome='settled_discrepancy' ORDER BY k.recorded_at DESC,k.id DESC LIMIT 12`,
      args,
    ),
  ]);
  return {
    practices: practices.rows,
    pending: pending.rows.slice(0, perPage),
    more: pending.rows.length > perPage,
    recent: recent.rows,
    discrepancies: discrepancies.rows,
  };
}
export async function changeSuspension(
  actor: Actor,
  ws: string,
  suspend: boolean,
  revision: number,
  reason: string,
  client?: PoolClient,
) {
  if (
    !["account_review", "review_completed"].includes(reason) ||
    reason !== (suspend ? "account_review" : "review_completed")
  )
    throw new BookingError("Choose the reason for this decision.");
  const change = async (c:PoolClient) => {
    await reviewerAccess(c, actor, ws, true);
    const grant = await c.query(
      "SELECT FROM billing_reviewers WHERE reviewer_workspace=$1 AND reviewer_account=$2 AND workspace_id=$3 AND may_suspend",
      [actor.workspace, actor.account, ws],
    );
    if (!grant.rowCount)
      throw new BillingAccessError("Billing supervisor access required.");
    const changed = await c.query(
      `UPDATE practice_subscriptions SET suspended_at=CASE WHEN $2 THEN now() END,revision=revision+1
      WHERE workspace_id=$1 AND revision=$3 AND (suspended_at IS NULL)=$2`,
      [ws, suspend, revision],
    );
    if (!changed.rowCount)
      throw new BookingError(
        "The subscription changed. Reload the finance workspace.",
      );
    await billingEvent(
      c,
      actor,
      ws,
      suspend ? "subscription_suspended" : "subscription_restored",
      null,
      reason,
    );
  };
  return client ? change(client) : serviceTransaction(change);
}
