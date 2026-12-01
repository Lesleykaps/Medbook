import type { PoolClient } from "pg";
import { transaction } from "../booking/clinic-database";
import { BookingError } from "../booking/operations";
import type { Actor } from "../booking/types";
import type { Queryable } from "../practice/access";
import { billingEvent, ownerAccess, requireIssuance } from "./access";
import type { Plan, Subscription } from "./types";

export async function currentSubscription(
  c: Queryable,
  ws: string,
): Promise<Subscription | null> {
  const q = await c.query<Subscription>(
    `SELECT v.*,
    CASE WHEN s.next_start>statement_timestamp() THEN s.next_plan_version END next_plan_version,
    CASE WHEN s.next_start>statement_timestamp() THEN p.name END next_name,
    CASE WHEN s.next_start>statement_timestamp() THEN s.next_start END next_start,
    CASE WHEN s.next_start>statement_timestamp() THEN s.next_end END next_end
    FROM billing_subscription_access v JOIN practice_subscriptions s USING(workspace_id)
    LEFT JOIN billing_plan_versions p ON p.id=s.next_plan_version WHERE v.workspace_id=$1`,
    [ws],
  );
  return q.rows[0] ?? null;
}
export async function rollTerm(c: PoolClient, ws: string) {
  // The read view makes a prepaid change effective at its boundary even if no worker runs.
  await c.query(
    `UPDATE practice_subscriptions SET plan_version=next_plan_version,term_kind='active',
    period_start=next_start,period_end=next_end,next_plan_version=NULL,next_start=NULL,next_end=NULL,
    revision=revision+1 WHERE workspace_id=$1 AND next_start<=statement_timestamp()`,
    [ws],
  );
}
export async function plansFor(c: Queryable, ws: string | null) {
  // Same-plan renewals use the enrolled version, including its agreed price.
  return (
    await c.query<Plan>(
      `SELECT p.* FROM billing_plan_catalog k
    LEFT JOIN billing_subscription_access s ON s.workspace_id=$1 AND s.code=k.code
    JOIN billing_plan_versions p ON p.id=coalesce(s.plan_version,k.plan_version)
    ORDER BY p.amount_cents NULLS LAST,p.name`,
      [ws],
    )
  ).rows;
}
export async function suggestedBillingName(c: Queryable, actor: Actor) {
  const {
    rows: [r],
  } = await c.query<{ name: string }>(
    `SELECT coalesce(
    (SELECT name FROM clinics WHERE workspace_id=$1 ORDER BY (id='pilot-clinic') DESC,id LIMIT 1),
    (SELECT name FROM accounts WHERE workspace_id=$1 AND id=$2)) AS name`,
    [actor.workspace, actor.account],
  );
  return r.name;
}
export async function enroll(actor: Actor, name?: string) {
  return transaction(async (c) => {
    await ownerAccess(c, actor, true);
    if (await currentSubscription(c, actor.workspace)) return;
    const billTo =
      name === undefined ? await suggestedBillingName(c, actor) : name.trim();
    await startSubscription(c, actor, billTo, true);
  });
}

export async function startSubscription(c: PoolClient, actor: Actor, billTo: string, trial: boolean) {
    if (trial) requireIssuance();
    if (!billTo || billTo.length > 120 || /[\u0000-\u001f\u007f]/u.test(billTo))
      throw new BookingError("Enter a billing name of up to 120 characters.");
    const added = await c.query(
      `INSERT INTO practice_subscriptions(workspace_id,billing_name,plan_version,term_kind,period_start,period_end)
      SELECT $1,$2,plan_version,CASE WHEN $3 THEN 'trial' ELSE 'active' END,statement_timestamp(),
        CASE WHEN $3 THEN statement_timestamp()+interval '14 days' END FROM billing_plan_catalog WHERE code=$4`,
      [actor.workspace, billTo, trial, trial ? "clinic" : "basic"],
    );
    if (!added.rowCount) throw new BookingError("The selected plan is currently unavailable.");
    await billingEvent(
      c,
      actor,
      actor.workspace,
      trial ? "trial_started" : "basic_started",
      null,
      "owner_enrollment",
    );
}
export async function changeTerm(
  actor: Actor,
  mode: "basic" | "cancel" | "resume",
  revision: number,
  confirmed: boolean,
) {
  if (!confirmed) throw new BookingError("Confirm the subscription change.");
  return transaction(async (c) => {
    const ws = actor.workspace;
    await ownerAccess(c, actor, true);
    const current = await currentSubscription(c, ws);
    if (!current || current.revision !== revision)
      throw new BookingError(
        "Subscription terms changed. Reload the page before continuing.",
      );
    await rollTerm(c, ws);
    if (current.status === "suspended")
      throw new BookingError(
        "Finance must restore the subscription before a plan change.",
      );
    const open = await c.query(
      "SELECT FROM billing_invoices WHERE workspace_id=$1 AND status='open'",
      [ws],
    );
    if (open.rowCount)
      throw new BookingError(
        "Finish or withdraw the open invoice before changing the subscription.",
      );
    if (mode === "basic") {
      if (current.next_plan_version)
        throw new BookingError(
          "A plan change is already scheduled. Review the scheduled term.",
        );
      if (current.code === "basic")
        throw new BookingError("The practice already has Basic.");
      const sql = `WITH free AS (SELECT plan_version FROM billing_plan_catalog WHERE code='basic')
        UPDATE practice_subscriptions s SET
        plan_version=CASE WHEN s.period_end>statement_timestamp() THEN s.plan_version ELSE free.plan_version END,
        term_kind=CASE WHEN s.period_end>statement_timestamp() THEN s.term_kind ELSE 'active' END,
        period_start=CASE WHEN s.period_end>statement_timestamp() THEN s.period_start ELSE statement_timestamp() END,
        next_plan_version=CASE WHEN s.period_end>statement_timestamp() THEN free.plan_version END,
        next_start=CASE WHEN s.period_end>statement_timestamp() THEN s.period_end END,
        period_end=CASE WHEN s.period_end>statement_timestamp() THEN s.period_end END,
        next_end=NULL,cancel_at_end=false,revision=revision+1 FROM free WHERE s.workspace_id=$1`;
      await c.query(sql, [ws]);
    } else if (mode === "cancel") {
      if (
        !current.period_end ||
        current.cancel_at_end ||
        (current.next_plan_version && current.next_end === null)
      )
        throw new BookingError("There is no paid renewal to cancel.");
      await c.query(
        "UPDATE practice_subscriptions SET cancel_at_end=true,revision=revision+1 WHERE workspace_id=$1",
        [ws],
      );
    } else {
      // A paid future term is always honored. Only an unpaid scheduled Basic change or notice of cancellation can be undone.
      if (
        !current.cancel_at_end &&
        !(current.next_plan_version && current.next_end === null)
      )
        throw new BookingError("There is no pending change to undo.");
      if (current.status === "cancelled")
        throw new BookingError("Request a new invoice to start another term.");
      await c.query(
        `UPDATE practice_subscriptions SET cancel_at_end=false,
        next_plan_version=CASE WHEN next_end IS NOT NULL THEN next_plan_version END,
        next_start=CASE WHEN next_end IS NOT NULL THEN next_start END,revision=revision+1 WHERE workspace_id=$1`,
        [ws],
      );
    }
    await billingEvent(
      c,
      actor,
      ws,
      mode === "basic"
        ? "basic_selected"
        : mode === "cancel"
          ? "cancellation_requested"
          : "pending_change_removed",
      null,
      "owner_request",
    );
  });
}
