import type { PoolClient } from "pg";
import { sessionUser } from "./auth";

export type Subscription = { status: string; trial_started_at: Date | null; trial_ends_at: Date | null;
  period_ends_at: Date | null; cancel_at_period_end: boolean; updated_at: Date };
export class SubscriptionError extends Error { constructor(public code: "denied" | "unavailable") { super(code); } }

export async function reconcileSubscriptions(c: PoolClient) {
  const ended = await c.query<{ practitioner_id: string; status: string }>(`
    UPDATE medbook_v2.subscriptions SET status=CASE WHEN cancel_at_period_end THEN 'cancelled' ELSE 'expired' END,
      updated_at=now() WHERE status='trial_active' AND trial_ends_at<=now()
    RETURNING practitioner_id,status`);
  const overdue = await c.query<{ practitioner_id: string; status: string }>(`
    UPDATE medbook_v2.subscriptions SET status=CASE WHEN cancel_at_period_end THEN 'cancelled' ELSE 'past_due' END,
      updated_at=now() WHERE status='active' AND period_ends_at<=now()
    RETURNING practitioner_id,status`);
  for (const item of [...ended.rows,...overdue.rows]) await c.query(
    "INSERT INTO medbook_v2.subscription_events(practitioner_id,kind) VALUES($1,$2)",[item.practitioner_id,item.status]);
  return ended.rows.length + overdue.rows.length;
}

export async function subscriptionForPractitioner(c: PoolClient, token: string) {
  const user = await sessionUser(c,token);
  if (!user?.practitioner) throw new SubscriptionError("denied");
  const result = await c.query<Subscription>(`SELECT s.status,s.trial_started_at,s.trial_ends_at,
    s.period_ends_at,s.cancel_at_period_end,s.updated_at FROM medbook_v2.subscriptions s
    JOIN medbook_v2.practitioner_workspaces p ON p.id=s.practitioner_id WHERE p.owner_user_id=$1`,[user.id]);
  return { user, subscription: result.rows[0] ?? null };
}

export async function scheduleSubscriptionCancellation(c: PoolClient, token: string, cancel: boolean) {
  const { user, subscription } = await subscriptionForPractitioner(c,token);
  if (!subscription || !["trial_active","active"].includes(subscription.status)) throw new SubscriptionError("unavailable");
  const result = await c.query<{ practitioner_id: string }>(`UPDATE medbook_v2.subscriptions s SET
    cancel_at_period_end=$2,updated_at=now() FROM medbook_v2.practitioner_workspaces p
    WHERE s.practitioner_id=p.id AND p.owner_user_id=$1 AND s.status IN ('trial_active','active')
      AND ((s.status='trial_active' AND s.trial_ends_at>now()) OR (s.status='active' AND s.period_ends_at>now()))
    RETURNING s.practitioner_id`,[user.id,cancel]);
  if (!result.rowCount) throw new SubscriptionError("unavailable");
  await c.query("INSERT INTO medbook_v2.subscription_events(practitioner_id,actor_user_id,kind) VALUES($1,$2,$3)",
    [result.rows[0].practitioner_id,user.id,cancel ? "cancellation_scheduled" : "cancellation_removed"]);
}
