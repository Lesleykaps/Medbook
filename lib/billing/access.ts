import type { PoolClient } from "pg";
import { db } from "../booking/clinic-database";
import { BookingError } from "../booking/operations";
import type { Actor } from "../booking/types";
import { managementAccess, type Queryable } from "../practice/access";

export const manualInvoicesEnabled = () =>
  process.env.MEDBOOK_MANUAL_INVOICES === "1";
export const rehearsalBilling = () =>
  process.env.MEDBOOK_BILLING_REHEARSAL === "1";
export class BillingAccessError extends BookingError {}

export async function ownerAccess(c: Queryable, actor: Actor, lock = false) {
  if (actor.demo || actor.role !== "admin")
    throw new BillingAccessError("Practice owner access required.");
  const access = await managementAccess(actor, c, lock);
  if (!access.owner)
    throw new BillingAccessError("Practice owner access required.");
}
export async function billingLinks(actor: Actor) {
  if (actor.demo || actor.role !== "admin")
    return { owner: false, reviewer: false, onboarding: false };
  const {
    rows: [r],
  } = await db().query<{ owner: boolean; reviewer: boolean; onboarding: boolean }>(
    `SELECT EXISTS(SELECT FROM practice_owners o WHERE (o.workspace_id,o.account_id)=(a.workspace_id,a.id)) AS owner,
       medbook_is_billing_reviewer(a.workspace_id,a.id) AS reviewer,
       EXISTS(SELECT FROM practice_owners o JOIN provider_onboarding n USING(workspace_id) WHERE (o.workspace_id,o.account_id)=(a.workspace_id,a.id)) AS onboarding
     FROM accounts a WHERE a.workspace_id=$1 AND a.id=$2 AND a.role='admin' AND a.disabled_at IS NULL`,
    [actor.workspace, actor.account],
  );
  return r ?? { owner: false, reviewer: false, onboarding: false };
}
export async function reviewerAccess(
  c: Queryable,
  actor: Actor,
  ws: string,
  lock = false,
) {
  if (actor.demo || actor.role !== "admin" || ws === actor.workspace)
    throw new BillingAccessError("Finance assignment required.");
  if (lock)
    await c.query("SELECT id FROM workspaces WHERE id=$1 FOR UPDATE", [ws]);
  const allowed = await c.query(
    `SELECT FROM billing_reviewers g JOIN accounts a
    ON (a.workspace_id,a.id)=(g.reviewer_workspace,g.reviewer_account)
    WHERE g.workspace_id=$1 AND a.workspace_id=$2 AND a.id=$3 AND a.role='admin' AND a.disabled_at IS NULL` +
      (lock ? " FOR SHARE OF g,a" : ""),
    [ws, actor.workspace, actor.account],
  );
  if (!allowed.rowCount)
    throw new BillingAccessError("Finance assignment required.");
}
export async function billingEvent(
  c: PoolClient,
  actor: Actor,
  ws: string,
  event: string,
  target: string | null,
  reason: string,
  outcome = "completed",
) {
  await c.query(
    "INSERT INTO billing_events(workspace_id,actor_workspace,actor_id,event,target,reason,outcome) VALUES($1,$2,$3,$4,$5,$6,$7)",
    [ws, actor.workspace, actor.account, event, target, reason, outcome],
  );
}
export function requireIssuance() {
  if (!manualInvoicesEnabled())
    throw new BookingError("New manual invoices and enrollments are paused.");
}
export function requestKey(value: string) {
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      value,
    )
  )
    throw new BookingError("Refresh this form and try again.");
  return value;
}
export function paymentFields(
  reference: string,
  amount: string,
  currency: string,
) {
  const ref = reference.trim().toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9./-]{2,63}$/.test(ref))
    throw new BookingError(
      "Enter a transfer reference of 3–64 letters, digits, dots, slashes or hyphens.",
    );
  if (
    !/^\d{1,7}(?:\.\d{1,2})?$/.test(amount) ||
    !["USD", "ZWG"].includes(currency)
  )
    throw new BookingError(
      "Enter a positive amount with up to two decimal places and choose its currency.",
    );
  const [whole, fraction = ""] = amount.split(".");
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (cents < 1) throw new BookingError("Enter a payment amount above zero.");
  return { ref, cents, currency };
}
