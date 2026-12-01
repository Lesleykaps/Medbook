import type { PoolClient } from "pg";
import { transaction as clinicTransaction } from "../booking/clinic-database";
import { transaction } from "@/lib/booking/service-database";
import { BookingError } from "@/lib/booking/operations";
import type { Actor } from "@/lib/booking/types";
import {
  assertOperator,
  platformAudit,
  type Operator,
  type PlatformRole,
} from "./identity";

import { platformEnabled } from "./identity-factors";
export { platformEnabled };
export const isUuid = (id: string) =>
  /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id);
export const roleLabels: Record<PlatformRole, string> = {
  operations: "Practice operations",
  verification: "Credential review",
  support: "Support",
  audit: "Audit",
  finance: "Subscription finance",
  security: "Security",
};
export const topicLabels = {
  booking_access: "Booking or sign-in issue",
  billing_query: "Subscription billing question",
  listing_accuracy: "Incorrect listing",
  clinical_complaint: "Complaint about care",
  privacy_incident: "Privacy incident",
  service_outage: "Service unavailable",
} as const;
export const caseStates = {
  open: "Open",
  in_progress: "In progress",
  escalated: "Escalated",
  resolved: "Resolved",
} as const;
export const resolutionLabels = {
  guidance_provided: "Guidance provided",
  service_restored: "Service restored",
  listing_corrected: "Listing corrected",
  referred_to_clinic: "Referred to the clinic",
  privacy_reviewed: "Privacy review completed",
} as const;
export type SupportCase = {
  id: string;
  topic: keyof typeof topicLabels;
  state: keyof typeof caseStates;
  resolution: keyof typeof resolutionLabels | null;
  revision: number;
  opened_at: Date;
  updated_at: Date;
  assigned_name: string | null;
  assigned_to: string | null;
};
export const human = (code: string) =>
  code
    .replaceAll("_", " ")
    .replaceAll(".", " · ")
    .replace(/^./, (v) => v.toUpperCase());
export const caseRef = (id: string) =>
  "SUP-" + id.substring(0, 8).toUpperCase();
// Attribution is limited to operators whose complete set of assignments the security lead oversees.
// Callers alias the event to e and pass practice IDs as $1 and the operator ID as $2.
export const managedLoginDenial = `e.workspace_id IS NULL AND e.action LIKE 'login.%' AND e.outcome='denied'
  AND EXISTS (SELECT FROM platform_operator_grants member WHERE member.operator_id=e.operator_id AND member.workspace_id=ANY($1::uuid[]))
  AND NOT EXISTS (SELECT FROM platform_operator_grants member WHERE member.operator_id=e.operator_id AND NOT EXISTS(
    SELECT FROM platform_operator_grants lead WHERE lead.operator_id=$2 AND lead.role='security' AND lead.workspace_id=member.workspace_id))`;
export async function workspaceScope(
  c: PoolClient,
  op: Operator,
  role: PlatformRole,
  requested?: string,
  fresh = false,
) {
  if (requested && !isUuid(requested))
    throw new BookingError("Choose an assigned practice.");
  const ids = await assertOperator(c, op, role, requested || undefined, fresh);
  const list = await c.query<{ id: string; name: string }>(
    `
    SELECT w.id,coalesce(s.billing_name,org.name,'Assigned practice') name FROM workspaces w
    LEFT JOIN practice_subscriptions s ON s.workspace_id=w.id
    LEFT JOIN LATERAL (SELECT name FROM clinics WHERE workspace_id=w.id ORDER BY id LIMIT 1) org ON true
    WHERE w.id=ANY($1::uuid[]) AND NOT w.demo ORDER BY name,w.id`,
    [ids],
  );
  const current = requested
    ? list.rows.find((item) => item.id === requested)
    : list.rows[0];
  if (!current) throw new BookingError("This practice is unavailable.");
  return { choices: list.rows, current };
}
export async function requireMember(c: PoolClient, actor: Actor) {
  if (!platformEnabled() || actor.demo)
    throw new BookingError("A named clinic account is required.");
  const ok = await c.query(
    "SELECT FROM accounts WHERE workspace_id=$1 AND id=$2 AND role=$3 AND disabled_at IS NULL FOR SHARE",
    [actor.workspace, actor.account, actor.role],
  );
  if (!ok.rowCount)
    throw new BookingError("Sign in with an active clinic account.");
}
export async function openSupportCase(
  actor: Actor,
  topic: string,
  key: string,
) {
  if (!Object.hasOwn(topicLabels, topic) || !isUuid(key))
    throw new BookingError(
      "Choose an issue and reopen this form if it has expired.",
    );
  return clinicTransaction(async (c) => {
    await requireMember(c, actor);
    const created = await c.query<{ id: string }>(
      `INSERT INTO platform_support_cases(workspace_id,opened_by,request_key,topic)
      VALUES($1,$2,$3,$4) ON CONFLICT(workspace_id,opened_by,request_key) DO NOTHING RETURNING id`,
      [actor.workspace, actor.account, key, topic],
    );
    if (created.rowCount) {
      await platformAudit(c, {
        operatorId: null,
        workspace: actor.workspace,
        action: "support.opened",
        target: created.rows[0].id,
        reason: topic,
      });
      return created.rows[0].id;
    }
    const prior = await c.query<{ id: string; topic: string }>(
      "SELECT id,topic FROM platform_support_cases WHERE workspace_id=$1 AND opened_by=$2 AND request_key=$3",
      [actor.workspace, actor.account, key],
    );
    if (prior.rows[0]?.topic !== topic)
      throw new BookingError("Open a new form to report a different issue.");
    return prior.rows[0].id;
  });
}
export async function mySupportCases(actor: Actor) {
  return clinicTransaction(async (c) => {
    await requireMember(c, actor);
    return (
      await c.query<
        Pick<
          SupportCase,
          "id" | "topic" | "state" | "resolution" | "updated_at"
        >
      >(
        "SELECT id,topic,state,resolution,updated_at FROM platform_support_cases WHERE workspace_id=$1 AND opened_by=$2 ORDER BY updated_at DESC,id LIMIT 80",
        [actor.workspace, actor.account],
      )
    ).rows;
  });
}
export async function supportQueue(
  op: Operator,
  requested?: string,
  state = "outstanding",
) {
  return transaction(async (c) => {
    const scope = await workspaceScope(c, op, "support", requested);
    const filter = Object.hasOwn(caseStates, state) ? state : "outstanding";
    const cases = await c.query<SupportCase>(
      `SELECT c.id,c.topic,c.state,c.resolution,c.revision,c.opened_at,c.updated_at,c.assigned_to,o.name assigned_name
      FROM platform_support_cases c LEFT JOIN platform_operators o ON o.id=c.assigned_to WHERE c.workspace_id=$1
      AND CASE WHEN $2='outstanding' THEN c.state<>'resolved' ELSE c.state=$2 END ORDER BY c.opened_at,c.id LIMIT 101`,
      [scope.current.id, filter],
    );
    return {
      ...scope,
      filter,
      cases: cases.rows.slice(0, 100),
      more: cases.rows.length > 100,
    };
  });
}
export async function progressCase(
  op: Operator,
  ws: string,
  id: string,
  revision: number,
  action: string,
  reason: string,
) {
  if (!isUuid(id) || !isUuid(ws) || !Number.isInteger(revision))
    throw new BookingError("Reload this case.");
  if (!["claim", "escalate", "resolve", "reopen"].includes(action))
    throw new BookingError("Choose a case action.");
  return transaction(async (c) => {
    await assertOperator(c, op, "support", ws, true);
    const item = (
      await c.query<SupportCase>(
        "SELECT * FROM platform_support_cases WHERE id=$1 AND workspace_id=$2 FOR UPDATE",
        [id, ws],
      )
    ).rows[0];
    if (!item || item.revision !== revision)
      throw new BookingError(
        "The case changed. Reload the queue to review its current state.",
      );
    if (
      (action === "claim" && item.state !== "open") ||
      (action === "reopen" && item.state !== "resolved") ||
      (["escalate", "resolve"].includes(action) &&
        (!["in_progress", "escalated"].includes(item.state) ||
          item.assigned_to !== op.id)) ||
      (action === "escalate" && item.state === "escalated")
    )
      throw new BookingError(
        "This action is unavailable for the current case or assignment.",
      );
    if (
      action === "resolve" &&
      (!Object.hasOwn(resolutionLabels, reason) ||
        (item.topic === "clinical_complaint" &&
          reason !== "referred_to_clinic") ||
        (item.topic === "privacy_incident" && reason !== "privacy_reviewed"))
    )
      throw new BookingError(
        "Choose the appropriate recorded resolution for this issue.",
      );
    if (
      action === "escalate" &&
      !["practice_lead", "privacy_lead", "service_owner"].includes(reason)
    )
      throw new BookingError("Choose the escalation destination.");
    const next = {
      claim: "in_progress",
      escalate: "escalated",
      resolve: "resolved",
      reopen: "open",
    }[action]!;
    await c.query(
      "UPDATE platform_support_cases SET state=$2,assigned_to=$3,resolution=$4,updated_at=now(),revision=revision+1 WHERE id=$1",
      [
        id,
        next,
        action === "reopen" ? null : op.id,
        action === "resolve" ? reason : null,
      ],
    );
    return platformAudit(c, {
      operatorId: op.id,
      workspace: ws,
      action: "support." + action,
      target: id,
      reason: ["resolve", "escalate"].includes(action) ? reason : "case_review",
    });
  });
}

type Counts = {
  providers: number;
  clinics: number;
  patients: number;
  visits: number;
  previous: number;
  failures: number;
  due: number;
};
export async function overview(op: Operator) {
  const roles = new Set(op.grants.map((g) => g.role));
  const cards: Promise<
    {
      title: string;
      value: number;
      caption: string;
      href?: string;
      attention?: boolean;
    }[]
  >[] = [];
  if (roles.has("operations"))
    cards.push(
      transaction(async (c) => {
        const ids = await assertOperator(c, op, "operations");
        const v = (
          await c.query<Counts>(
            `SELECT
      (SELECT count(DISTINCT (workspace_id,practitioner_id))::int FROM doctors WHERE workspace_id=ANY($1::uuid[])) providers,
      (SELECT count(*)::int FROM clinics WHERE workspace_id=ANY($1::uuid[])) clinics,
      (SELECT count(*)::int FROM accounts WHERE role='patient' AND disabled_at IS NULL AND workspace_id=ANY($1::uuid[])) patients,
      (SELECT count(*)::int FROM appointments WHERE workspace_id=ANY($1::uuid[]) AND created_at>=now()-interval '7 days') visits,
      (SELECT count(*)::int FROM appointments WHERE workspace_id=ANY($1::uuid[]) AND created_at>=now()-interval '14 days' AND created_at<now()-interval '7 days') previous,
      (SELECT count(*)::int FROM appointment_notifications WHERE workspace_id=ANY($1::uuid[]) AND status='failed') failures`,
            [ids],
          )
        ).rows[0];
        return [
          {
            title: "Bookings created",
            value: v.visits,
            caption: "Past 7 days · " + v.previous + " in the preceding 7 days",
            href: "/platform/appointments",
          },
          {
            title: "Delivery failures",
            attention: true,
            value: v.failures,
            caption: "Booking notices currently marked failed",
            href: "/platform/appointments?view=delivery",
          },
          {
            title: "Practitioners",
            value: v.providers,
            caption: "Distinct practitioners in assigned practices",
            href: "/platform/providers",
          },
          {
            title: "Clinic branches",
            value: v.clinics,
            caption: "Branches in assigned practices",
            href: "/platform/practices",
          },
          {
            title: "Patient accounts",
            value: v.patients,
            caption: "Active accounts in assigned practices",
          },
        ];
      }),
    );
  if (roles.has("verification"))
    cards.push(
      transaction(async (c) => {
        const ids = await assertOperator(c, op, "verification");
        const v = (
          await c.query<{ pending: number; expiring: number }>(
            `SELECT count(*) FILTER (WHERE status IN ('submitted','under_review'))::int pending,
      count(*) FILTER (WHERE status='approved' AND expires_at<=now()+interval '30 days')::int expiring FROM platform_case_register WHERE workspace_id=ANY($1::uuid[])`,
            [ids],
          )
        ).rows[0];
        return [
          {
            title: "Awaiting review",
            attention: true,
            value: v.pending,
            caption: "Submitted and assigned credential cases",
            href: "/platform/verification",
          },
          {
            title: "Expiring credentials",
            attention: true,
            value: v.expiring,
            caption: "Approved credentials due within 30 days",
            href: "/platform/verification?due=soon",
          },
        ];
      }),
    );
  if (roles.has("support"))
    cards.push(
      transaction(async (c) => {
        const ids = await assertOperator(c, op, "support");
        const v = await c.query(
          "SELECT count(*)::int n FROM platform_support_cases WHERE workspace_id=ANY($1::uuid[]) AND state<>'resolved'",
          [ids],
        );
        return [
          {
            title: "Open support cases",
            attention: true,
            value: v.rows[0].n,
            caption: "Includes escalated complaints and incidents",
            href: "/platform/support",
          },
        ];
      }),
    );
  if (roles.has("finance"))
    cards.push(
      transaction(async (c) => {
        const ids = await assertOperator(c, op, "finance");
        const v = (
          await c.query(
            `SELECT (SELECT count(*)::int FROM billing_subscription_access WHERE workspace_id=ANY($1::uuid[]) AND status='active') active,
      (SELECT count(*)::int FROM billing_proofs WHERE workspace_id=ANY($1::uuid[]) AND status='exception') exceptions`,
            [ids],
          )
        ).rows[0];
        return [
          {
            title: "Active subscriptions",
            value: v.active,
            caption: "Assigned practices with an active plan",
            href: "/platform/subscriptions",
          },
          {
            title: "Payment exceptions",
            attention: true,
            value: v.exceptions,
            caption: "Transfer submissions flagged for reconciliation",
            href: "/platform/subscriptions",
          },
        ];
      }),
    );
  if (roles.has("security") || roles.has("audit"))
    cards.push(
      transaction(async (c) => {
        const ids = await assertOperator(
          c,
          op,
          roles.has("audit") ? "audit" : "security",
        );
        const v = await c.query(
          `SELECT count(*)::int n FROM platform_audit_events e WHERE (workspace_id=ANY($1::uuid[]) OR (workspace_id IS NULL AND operator_id=$2) OR (${managedLoginDenial})) AND outcome='denied' AND occurred_at>=now()-interval '24 hours'`,
          [ids, op.id],
        );
        return [
          {
            title: "Denied actions",
            attention: true,
            value: v.rows[0].n,
            caption: "Assigned practice and operator denials, past 24 hours",
            href:
              !roles.has("security") && roles.has("audit")
                ? "/platform/audit?outcome=denied"
                : "/platform/settings",
          },
        ];
      }),
    );
  return (await Promise.all(cards)).flat();
}
