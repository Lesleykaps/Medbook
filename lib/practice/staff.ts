import { randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import { db, transaction } from "@/lib/booking/clinic-database";
import {
  expansionLimits,
  invitationFeature,
  requireExpansion,
} from "@/lib/billing/entitlements";
import { tokenDigest } from "@/lib/booking/identity";
import { BookingError } from "@/lib/booking/operations";
import type { Actor } from "@/lib/booking/types";
import {
  audit,
  assertBranch,
  changeReason,
  managementAccess,
  type Queryable,
} from "./access";
import { createOffering } from "./settings";

export type StaffMember = {
  id: string;
  name: string;
  role: "doctor" | "receptionist" | "admin";
  email: string;
  branches: string[];
  branch: string | null;
  status: "Active" | "Invited" | "Expired" | "Revoked";
  owner: boolean;
};
export async function staffRoster(actor: Actor) {
  const permissions = await managementAccess(actor, db());
  const [people, transfers, events, limits] = await Promise.all([
    db().query<StaffMember>(
      `SELECT a.id,a.name,a.role,l.email,COALESCE(o.account_id=a.id,false) owner,
 CASE WHEN a.disabled_at IS NOT NULL THEN 'Revoked' WHEN medbook_staff_activated(l.workspace_id,l.account_id) THEN 'Active' WHEN l.invite_expires_at>now() THEN 'Invited' ELSE 'Expired' END status,
 r.clinic_id AS branch, ARRAY(SELECT DISTINCT c.name FROM clinics c WHERE c.workspace_id=a.workspace_id AND
 (a.role='admin' OR c.id=r.clinic_id OR EXISTS(SELECT FROM doctors d WHERE (d.workspace_id,d.clinic_id,d.practitioner_id)=(c.workspace_id,c.id,a.id))) ORDER BY c.name) branches
 FROM accounts a JOIN pilot_logins l ON (l.workspace_id,l.account_id)=(a.workspace_id,a.id)
 LEFT JOIN practice_owners o ON o.workspace_id=a.workspace_id LEFT JOIN reception_assignments r ON (r.workspace_id,r.account_id)=(a.workspace_id,a.id)
 WHERE a.workspace_id=$1 AND a.role<>'patient' ORDER BY a.disabled_at NULLS FIRST,a.name`,
      [actor.workspace],
    ),
    db().query(
      "SELECT t.offer_id,t.nominee,a.name FROM ownership_transfers t JOIN accounts a ON (a.workspace_id,a.id)=(t.workspace_id,t.nominee) WHERE t.workspace_id=$1 AND t.expires_at>now()",
      [actor.workspace],
    ),
    db().query(
      "SELECT e.id,e.event,a.name,e.reason,e.outcome,e.recorded_at FROM practice_audit e JOIN accounts a ON (a.workspace_id,a.id)=(e.workspace_id,e.actor_id) WHERE e.workspace_id=$1 ORDER BY e.id DESC LIMIT 12",
      [actor.workspace],
    ),
    expansionLimits(db(), actor.workspace),
  ]);
  return {
    ...permissions,
    members: people.rows,
    limits,
    transfer: transfers.rows[0],
    events: events.rows,
  };
}
const inviteSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(254),
  role: z.enum(["doctor", "receptionist", "admin"]),
  branch: z.string().max(100),
  discipline: z.string().max(120),
});
export type InvitationInput = z.infer<typeof inviteSchema>;
async function issue(c: Queryable, ws: string, id: string) {
  const code = randomBytes(32).toString("hex");
  await c.query(
    "UPDATE pilot_logins SET invite_hash=$3,invite_expires_at=now()+interval '7 days' WHERE workspace_id=$1 AND account_id=$2",
    [ws, id, tokenDigest(code)],
  );
  return code;
}
export async function inviteStaff(
  actor: Actor,
  input: InvitationInput,
  reason: string,
) {
  const parsed = inviteSchema.safeParse(input);
  if (!parsed.success)
    throw new BookingError("Enter a name, valid email and staff role.");
  const v = parsed.data;
  return transaction(async (c) => {
    const { owner } = await managementAccess(actor, c, true);
    if (v.role === "admin" && !owner)
      throw new BookingError(
        "Only the practice owner can invite another manager.",
      );
    if (v.role !== "admin") {
      await assertBranch(c, actor.workspace, v.branch);
      await requireExpansion(c, actor.workspace, v.role);
    }
    const id = "staff-" + randomUUID().slice(0, 16);
    await c.query(
      "INSERT INTO accounts(workspace_id,id,name,role) VALUES($1,$2,$3,$4)",
      [actor.workspace, id, v.name, v.role],
    );
    const login = await c.query(
      "INSERT INTO pilot_logins(workspace_id,account_id,email) VALUES($1,$2,$3) ON CONFLICT(email) DO NOTHING RETURNING account_id",
      [actor.workspace, id, v.email.toLowerCase()],
    );
    if (!login.rowCount)
      throw new BookingError(
        "This invitation could not be issued. Check the address and the existing staff list.",
      );
    if (v.role === "doctor")
      await createOffering(
        c,
        actor.workspace,
        v.branch,
        id,
        {
          service: "Consultation",
          fee: 0,
          minutes: 30,
          buffer: 0,
          lead: 0,
          horizon: 28,
        },
        v.discipline,
      );
    if (v.role === "receptionist")
      await c.query("INSERT INTO reception_assignments VALUES($1,$2,$3)", [
        actor.workspace,
        id,
        v.branch,
      ]);
    await audit(
      c,
      actor,
      "staff_invited",
      id,
      v.role === "admin" ? null : v.branch,
      changeReason(reason),
    );
    return { id, code: await issue(c, actor.workspace, id) };
  });
}
export async function changeStaff(
  actor: Actor,
  id: string,
  action: "revoke" | "reissue" | "assign",
  branch: string,
  reason: string,
  previousBranch?: string,
) {
  return transaction(async (c) => {
    const { owner } = await managementAccess(actor, c, true);
    const {
      rows: [m],
    } = await c.query(
      `SELECT l.email,a.role,a.disabled_at,medbook_staff_activated(l.workspace_id,l.account_id) AS activated,l.invite_expires_at>statement_timestamp() AS reserved,COALESCE(o.account_id=a.id,false) owner FROM accounts a
 JOIN pilot_logins l ON (l.workspace_id,l.account_id)=(a.workspace_id,a.id) LEFT JOIN practice_owners o ON o.workspace_id=a.workspace_id
 WHERE a.workspace_id=$1 AND a.id=$2 AND a.role<>'patient' FOR UPDATE OF l,a`,
      [actor.workspace, id],
    );
    if (!m || m.disabled_at)
      throw new BookingError("This staff account is unavailable.");
    if (m.owner)
      throw new BookingError(
        "Transfer ownership before changing the owner’s access.",
      );
    if (id === actor.account || (!owner && m.role === "admin"))
      throw new BookingError(
        "Only the practice owner can manage other managers.",
      );
    let code: string | undefined;
    const why = changeReason(reason);
    if (action === "reissue") {
      if (m.activated)
        throw new BookingError(
          "This member has already activated their account.",
        );
      const feature = invitationFeature(m.role, m.reserved);
      if (feature) await requireExpansion(c, actor.workspace, feature);
      code = await issue(c, actor.workspace, id);
    } else if (action === "revoke") {
      await c.query(
        "UPDATE accounts SET disabled_at=clock_timestamp() WHERE workspace_id=$1 AND id=$2",
        [actor.workspace, id],
      );
      await c.query(
        "UPDATE pilot_logins SET invite_hash=NULL,invite_expires_at=NULL WHERE workspace_id=$1 AND account_id=$2",
        [actor.workspace, id],
      );
      await c.query(
        "DELETE FROM sessions WHERE workspace_id=$1 AND account_id=$2",
        [actor.workspace, id],
      );
      await c.query(
        "DELETE FROM reception_assignments WHERE workspace_id=$1 AND account_id=$2",
        [actor.workspace, id],
      );
      await c.query(
        "DELETE FROM ownership_transfers WHERE workspace_id=$1 AND nominee=$2",
        [actor.workspace, id],
      );
    } else if (action === "assign" && m.role === "receptionist") {
      await assertBranch(c, actor.workspace, branch);
      if (
        previousBranch !== undefined &&
        !(
          await c.query(
            "SELECT FROM reception_assignments WHERE workspace_id=$1 AND account_id=$2 AND clinic_id=$3 FOR UPDATE",
            [actor.workspace, id, previousBranch],
          )
        ).rowCount
      )
        throw new BookingError(
          "The branch assignment changed. Reload before saving.",
        );
      await c.query(
        "INSERT INTO reception_assignments VALUES($1,$2,$3) ON CONFLICT(workspace_id,account_id) DO UPDATE SET clinic_id=excluded.clinic_id",
        [actor.workspace, id, branch],
      );
    } else throw new BookingError("Choose a valid staff change.");
    await audit(
      c,
      actor,
      {
        revoke: "access_revoked",
        assign: "branch_assigned",
        reissue: "invitation_reissued",
      }[action],
      id,
      action === "assign" ? branch : null,
      why,
    );
    return { code, recipient: code ? m.email : undefined };
  });
}
export async function transferOwner(
  actor: Actor,
  action: "propose" | "accept" | "withdraw",
  nominee: string,
  reason: string,
  offerId?: string,
) {
  return transaction(async (c) => {
    const { owner } = await managementAccess(actor, c, true);
    if (action === "accept") {
      const transfer = await c.query(
        "SELECT proposed_by FROM ownership_transfers WHERE workspace_id=$1 AND nominee=$2 AND offer_id::text=$3 AND expires_at>now() FOR UPDATE",
        [actor.workspace, actor.account, offerId ?? ""],
      );
      if (!transfer.rowCount)
        throw new BookingError(
          "There is no current ownership offer for this account.",
        );
      await c.query(
        "UPDATE practice_owners SET account_id=$2 WHERE workspace_id=$1",
        [actor.workspace, actor.account],
      );
      await c.query("DELETE FROM ownership_transfers WHERE workspace_id=$1", [
        actor.workspace,
      ]);
    } else if (owner && action === "withdraw") {
      const removed = await c.query(
        "DELETE FROM ownership_transfers WHERE workspace_id=$1 AND offer_id::text=$2",
        [actor.workspace, offerId ?? ""],
      );
      if (!removed.rowCount)
        throw new BookingError(
          "This ownership offer changed. Reload before continuing.",
        );
    } else if (owner && action === "propose") {
      if (
        nominee === actor.account ||
        !(
          await c.query(
            "SELECT 1 FROM accounts a JOIN pilot_logins l ON (l.workspace_id,l.account_id)=(a.workspace_id,a.id) WHERE a.workspace_id=$1 AND a.id=$2 AND a.role='admin' AND a.disabled_at IS NULL AND medbook_staff_activated(l.workspace_id,l.account_id)",
            [actor.workspace, nominee],
          )
        ).rowCount
      )
        throw new BookingError("Choose another activated practice manager.");
      await c.query(
        "INSERT INTO ownership_transfers(workspace_id,proposed_by,nominee) VALUES($1,$2,$3) ON CONFLICT(workspace_id) DO UPDATE SET proposed_by=excluded.proposed_by,nominee=excluded.nominee,offer_id=excluded.offer_id,expires_at=excluded.expires_at",
        [actor.workspace, actor.account, nominee],
      );
    } else throw new BookingError("Practice owner access required.");
    await audit(
      c,
      actor,
      "ownership_" + action,
      action === "accept" ? actor.account : nominee || null,
      null,
      changeReason(reason),
    );
  });
}
