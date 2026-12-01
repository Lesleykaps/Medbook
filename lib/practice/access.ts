import type { PoolClient } from "pg";
import { db } from "@/lib/booking/clinic-database";
import { BookingError } from "@/lib/booking/operations";
import type { Actor } from "@/lib/booking/types";

export type PracticeBranch = {
  id: string;
  name: string;
  city: string;
  revision: number;
};
export type Queryable = ReturnType<typeof db>;
export const branchScope = `a.disabled_at IS NULL AND (
 a.role='admin' OR (a.role='doctor' AND EXISTS(SELECT FROM doctors d WHERE (d.workspace_id,d.clinic_id,d.practitioner_id)=(c.workspace_id,c.id,a.id)))
 OR (a.role='receptionist' AND EXISTS(SELECT FROM reception_scope r WHERE (r.workspace_id,r.clinic_id,r.account_id)=(c.workspace_id,c.id,a.id))))`;
export async function branchesFor(actor: Actor, client: Queryable = db()) {
  if (actor.demo || actor.role === "patient")
    throw new BookingError("Sign in with your practice account.");
  return (
    await client.query<PracticeBranch>(
      `SELECT c.id,c.name,c.city,c.revision FROM clinics c JOIN accounts a ON a.workspace_id=c.workspace_id AND a.id=$2 AND a.role=$3
 WHERE c.workspace_id=$1 AND ${branchScope} ORDER BY c.name,c.id`,
      [actor.workspace, actor.account, actor.role],
    )
  ).rows;
}
export async function managementAccess(
  actor: Actor,
  client: Queryable,
  lock = false,
) {
  if (actor.demo || actor.role !== "admin")
    throw new BookingError("Practice manager access required.");
  if (lock)
    await client.query("SELECT id FROM workspaces WHERE id=$1 FOR UPDATE", [
      actor.workspace,
    ]);
  const { rows } = await client.query(
    `SELECT o.account_id=$2 AS owner,o.account_id IS NOT NULL AS designated FROM accounts a
 LEFT JOIN practice_owners o ON o.workspace_id=a.workspace_id WHERE a.workspace_id=$1 AND a.id=$2 AND a.role='admin' AND a.disabled_at IS NULL` +
      (lock ? " FOR SHARE OF a" : ""),
    [actor.workspace, actor.account],
  );
  if (!rows[0]) throw new BookingError("Practice access has ended.");
  return {
    owner: Boolean(rows[0].owner),
    designated: Boolean(rows[0].designated),
  };
}
export async function audit(
  c: Queryable,
  actor: Actor,
  event: string,
  target: string | null,
  clinic: string | null,
  reason: string,
  outcome = "completed",
) {
  await c.query(
    "INSERT INTO practice_audit(workspace_id,actor_id,event,target,clinic_id,reason,outcome) VALUES($1,$2,$3,$4,$5,$6,$7)",
    [actor.workspace, actor.account, event, target, clinic, reason, outcome],
  );
}
export const practiceReasonLabels = {
  staffing: "Staffing change",
  permissions: "Access review",
  scheduling: "Scheduling change",
  setup: "Practice setup",
} as const;
export function changeReason(value: string) {
  if (!Object.hasOwn(practiceReasonLabels, value))
    throw new BookingError("Choose a reason for the change.");
  return value;
}
export async function assertBranch(c: Queryable, ws: string, id: string) {
  if (
    !(
      await c.query("SELECT 1 FROM clinics WHERE workspace_id=$1 AND id=$2", [
        ws,
        id,
      ])
    ).rowCount
  )
    throw new BookingError("Branch unavailable.");
}
