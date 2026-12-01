import { transaction } from "@/lib/booking/service-database";
import { BookingError } from "@/lib/booking/operations";
import {
  assertOperator,
  durableDenial,
  platformAudit,
  type Operator,
  type PlatformRole,
} from "./identity";
import {
  workspaceScope,
  isUuid,
  roleLabels,
  managedLoginDenial,
} from "./operations";

export async function directory(
  op: Operator,
  kind: "practices" | "providers",
  requested?: string,
  query = "",
) {
  return transaction(async (c) => {
    const scope = await workspaceScope(c, op, "operations", requested);
    const term = query.trim().slice(0, 100);
    const rows = await c.query<{
      id: string;
      name: string;
      place: string;
      published: boolean;
      case_id: string | null;
      status: string | null;
      upcoming: number;
    }>(
      kind === "practices"
        ? `
      SELECT b.id,b.name,b.city place,EXISTS(SELECT FROM published_directory_offerings p JOIN doctor_profiles dp ON (p.workspace_id,p.doctor_id)=(dp.workspace_id,dp.doctor_id) JOIN doctors d ON (dp.workspace_id,dp.doctor_id)=(d.workspace_id,d.id) WHERE p.workspace_id=b.workspace_id AND d.clinic_id=b.id) published,
        v.id case_id,v.status,(SELECT count(*)::int FROM appointments a JOIN schedule_slots s ON s.id=a.slot_id JOIN doctors d ON (s.workspace_id,s.doctor_id)=(d.workspace_id,d.id) WHERE a.workspace_id=b.workspace_id AND d.clinic_id=b.id AND s.starts_at>=now() AND (a.status IN ('confirmed','checked_in') OR (a.status IN ('awaiting_payment','pending_review') AND a.hold_until>now()))) upcoming
      FROM clinics b LEFT JOIN platform_case_register v ON v.workspace_id=b.workspace_id AND v.clinic_id=b.id AND v.kind='facility'
      WHERE b.workspace_id=$1 AND ($2='' OR strpos(lower(b.name||' '||b.city),lower($2))>0) ORDER BY b.name,b.id LIMIT 101`
        : `
      SELECT d.id,a.name,b.name place,EXISTS(SELECT FROM published_directory_offerings p WHERE (p.workspace_id,p.doctor_id)=(d.workspace_id,d.id)) published,
        v.id case_id,v.status,(SELECT count(*)::int FROM appointments ap JOIN schedule_slots s ON s.id=ap.slot_id WHERE (s.workspace_id,s.doctor_id)=(d.workspace_id,d.id) AND s.starts_at>=now() AND (ap.status IN ('confirmed','checked_in') OR (ap.status IN ('awaiting_payment','pending_review') AND ap.hold_until>now()))) upcoming
      FROM doctors d JOIN accounts a ON (d.workspace_id,d.practitioner_id)=(a.workspace_id,a.id)
      JOIN clinics b ON (b.workspace_id,b.id)=(d.workspace_id,d.clinic_id)
      LEFT JOIN platform_case_register v ON v.workspace_id=d.workspace_id AND v.doctor_id=d.id AND v.kind='provider'
      WHERE d.workspace_id=$1 AND ($2='' OR strpos(lower(a.name||' '||b.name),lower($2))>0) ORDER BY a.name,b.name,d.id LIMIT 101`,
      [scope.current.id, term],
    );
    return {
      ...scope,
      term,
      rows: rows.rows.slice(0, 100),
      more: rows.rows.length > 100,
    };
  });
}
export async function appointmentOps(
  op: Operator,
  requested?: string,
  delivery = false,
  offset = 0,
) {
  return transaction(async (c) => {
    const scope = await workspaceScope(c, op, "operations", requested);
    const results = await c.query<{
      reference: string;
      clinic: string;
      starts_at: Date;
      status: string;
      failures: number;
    }>(
      `
      SELECT a.reference,b.name clinic,s.starts_at,a.status,
        (SELECT count(*)::int FROM appointment_notifications n WHERE (n.workspace_id,n.reference)=(a.workspace_id,a.reference) AND n.status='failed') failures
      FROM appointments a JOIN schedule_slots s ON (a.workspace_id,a.slot_id)=(s.workspace_id,s.id)
      JOIN doctors d ON (d.workspace_id,d.id)=(s.workspace_id,s.doctor_id)
      JOIN clinics b ON (b.workspace_id,b.id)=(d.workspace_id,d.clinic_id)
      WHERE a.workspace_id=$1 AND CASE WHEN $2 THEN EXISTS(SELECT FROM appointment_notifications n WHERE n.workspace_id=a.workspace_id AND n.reference=a.reference AND n.status='failed')
      ELSE a.created_at>=now()-interval '30 days' END
      ORDER BY s.starts_at DESC,a.reference LIMIT 26 OFFSET $3`,
      [scope.current.id, delivery, offset],
    );
    return {
      ...scope,
      rows: results.rows.slice(0, 25),
      more: results.rows.length > 25,
    };
  });
}

export type AuditRow = {
  id: string;
  actor: string;
  occurred_at: Date;
  action: string;
  target: string | null;
  outcome: string;
  reason: string | null;
};
export async function auditRows(
  op: Operator,
  requested: string | undefined,
  outcome: string,
  q: string,
  page: number,
  exporting = false,
) {
  return transaction(async (c) => {
    const scope = await workspaceScope(c, op, "audit", requested, exporting);
    const filter = ["allowed", "denied"].includes(outcome) ? outcome : "all";
    const term = q.trim().toLowerCase().slice(0, 90);
    const rows = await c.query<AuditRow>(
      `
      SELECT e.id,coalesce(o.name,'Account or system') actor,e.occurred_at,e.action,e.target,e.outcome,e.reason
      FROM platform_audit_events e LEFT JOIN platform_operators o ON o.id=e.operator_id
      WHERE (e.workspace_id=$1 OR (e.workspace_id IS NULL AND e.operator_id=$2))
        AND ($3='all' OR e.outcome=$3) AND ($4='' OR strpos(lower(e.action),$4)>0 OR e.id::text=$4)
      ORDER BY e.occurred_at DESC,e.id DESC LIMIT $5 OFFSET $6`,
      [
        scope.current.id,
        op.id,
        filter,
        term,
        exporting ? 501 : 26,
        exporting ? 0 : 25 * (page - 1),
      ],
    );
    const auditId = exporting
      ? await platformAudit(c, {
          operatorId: op.id,
          workspace: scope.current.id,
          action: "audit.exported",
          reason: "filtered_events",
        })
      : undefined;
    const limit = exporting ? 500 : 25;
    return {
      ...scope,
      filter,
      term,
      rows: rows.rows.slice(0, limit),
      more: rows.rows.length > limit,
      auditId,
    };
  });
}
export async function securitySettings(op: Operator, requested?: string) {
  return transaction(async (c) => {
    const scope = await workspaceScope(c, op, "security", requested);
    const ws = scope.current.id;
    const operators = await c.query<{
      id: string;
      name: string;
      roles: PlatformRole[];
      manageable: boolean;
    }>(
      `
      SELECT o.id,o.name,array_agg(g.role ORDER BY g.role) roles, o.id<>$2 AND NOT EXISTS(SELECT FROM platform_operator_grants t
      WHERE t.operator_id=o.id AND NOT EXISTS(SELECT FROM platform_operator_grants me WHERE me.operator_id=$2 AND me.role='security' AND me.workspace_id=t.workspace_id)) manageable
      FROM platform_operator_grants g JOIN platform_operators o ON g.operator_id=o.id WHERE g.workspace_id=$1 AND o.disabled_at IS NULL GROUP BY o.id ORDER BY o.name`,
      [ws, op.id],
    );
    const staff = await c.query<{
      id: string;
      name: string;
      role: string;
      active: number;
    }>(
      `SELECT a.id,a.name,a.role,(SELECT count(*)::int FROM sessions s WHERE (s.workspace_id,s.account_id)=(a.workspace_id,a.id) AND expires_at>now()) active
      FROM accounts a JOIN pilot_logins l ON (a.workspace_id,a.id)=(l.workspace_id,l.account_id) WHERE a.workspace_id=$1 AND a.role<>'patient' AND a.disabled_at IS NULL ORDER BY a.name`,
      [ws],
    );
    const failures = await c.query<
      Pick<AuditRow, "id" | "action" | "reason" | "occurred_at">
    >(
      `SELECT id,action,reason,occurred_at FROM platform_audit_events e WHERE (workspace_id=ANY($1::uuid[]) OR (workspace_id IS NULL AND operator_id=$2) OR (${managedLoginDenial}))
      AND outcome='denied' AND occurred_at>=now()-interval '24 hours' ORDER BY occurred_at DESC LIMIT 20`,
      [[ws], op.id],
    );
    return {
      ...scope,
      operators: operators.rows,
      staff: staff.rows,
      failures: failures.rows,
    };
  });
}
export async function securityChange(
  op: Operator,
  ws: string,
  target: string,
  action: string,
  role: string,
  reason: string,
) {
  if (
    !isUuid(ws) ||
    !["access_review", "staff_change", "suspected_compromise"].includes(reason)
  )
    throw new BookingError("Choose a reason for this access change.");
  return transaction(async (c) => {
    await c.query("SELECT pg_advisory_xact_lock(7394215)");
    const scopes = await assertOperator(c, op, "security", ws, true);
    if (action === "clinic_signout") {
      const member = await c.query(
        "SELECT FROM accounts a JOIN pilot_logins l ON (a.workspace_id,a.id)=(l.workspace_id,l.account_id) WHERE a.workspace_id=$1 AND a.id=$2 AND a.role<>'patient' AND a.disabled_at IS NULL FOR UPDATE OF a",
        [ws, target],
      );
      if (!member.rowCount)
        throw new BookingError(
          "Choose an active staff member in this practice.",
        );
      await c.query(
        "DELETE FROM sessions WHERE workspace_id=$1 AND account_id=$2",
        [ws, target],
      );
    } else {
      if (
        !["grant", "revoke", "operator_signout"].includes(action) ||
        !isUuid(target) ||
        target === op.id
      )
        throw new BookingError("Choose another assigned operator.");
      await c.query(
        "SELECT id FROM platform_operators WHERE id=$1 AND disabled_at IS NULL FOR UPDATE",
        [target],
      );
      const available = await c.query<{
        workspace_id: string;
        role: PlatformRole;
      }>(
        "SELECT workspace_id,role FROM platform_operator_grants WHERE operator_id=$1 FOR UPDATE",
        [target],
      );
      const all = available.rows;
      // Ending every session changes every workspace. The security lead needs all of those scopes.
      const allSecurity = await assertOperator(c, op, "security");
      if (
        !scopes.includes(ws) ||
        !all.some((a) => a.workspace_id === ws) ||
        all.some((a) => !allSecurity.includes(a.workspace_id))
      ) {
        await durableDenial({
          operatorId: op.id,
          workspace: ws,
          action: "security.assignment_change",
          target,
          reason: "target_outside_scope",
        });
        throw new BookingError(
          "This operator has assignments outside your authority.",
        );
      }
      if (action !== "operator_signout") {
        if (!Object.hasOwn(roleLabels, role) || role === "security") {
          await durableDenial({
            operatorId: op.id,
            workspace: ws,
            action: "security.assignment_change",
            target,
            reason: "protected_role",
          });
          throw new BookingError("Choose a delegable role.");
        }
        const prior = all.some((a) => a.workspace_id === ws && a.role === role);
        if ((action === "grant" && prior) || (action === "revoke" && !prior))
          throw new BookingError("The assignment changed. Reload settings.");
        if (action === "grant")
          await c.query(
            "INSERT INTO platform_operator_grants(operator_id,workspace_id,role) VALUES($1,$2,$3)",
            [target, ws, role],
          );
        else
          await c.query(
            "DELETE FROM platform_operator_grants WHERE operator_id=$1 AND workspace_id=$2 AND role=$3",
            [target, ws, role],
          );
      }
      await c.query(
        "UPDATE platform_sessions SET revoked_at=clock_timestamp() WHERE operator_id=$1 AND revoked_at IS NULL",
        [target],
      );
      await c.query(
        "DELETE FROM platform_login_challenges WHERE operator_id=$1",
        [target],
      );
    }
    return platformAudit(c, {
      operatorId: op.id,
      workspace: ws,
      action:
        "security." +
        action +
        (["grant", "revoke"].includes(action) ? "." + role : ""),
      target,
      reason,
    });
  });
}
