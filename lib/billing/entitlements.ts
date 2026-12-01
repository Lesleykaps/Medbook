import { BookingError } from "@/lib/booking/operations";
import type { Queryable } from "@/lib/practice/access";
import type { Subscription } from "./types";

// A solo owner uses the owner login to manage their own named practitioner.
// Additional branch offerings for the same person never consume another seat.
const capacityColumns = `
  (SELECT count(*)::int FROM accounts a LEFT JOIN pilot_logins l
     ON (l.workspace_id,l.account_id)=(a.workspace_id,a.id)
   WHERE a.workspace_id=$1 AND a.role='doctor' AND a.disabled_at IS NULL
     AND (medbook_staff_activated(l.workspace_id,l.account_id) OR l.invite_expires_at>statement_timestamp()
       OR EXISTS(SELECT FROM provider_onboarding o WHERE o.workspace_id=a.workspace_id AND o.kind='individual' AND o.doctor_id=a.id))) AS seats,
  (SELECT count(*)::int FROM clinics WHERE workspace_id=$1) AS branches`;

type Usage = { seats: number; branches: number; emails: number };
export async function billingUsage(
  c: Queryable,
  workspace: string,
): Promise<Usage> {
  const {
    rows: [usage],
  } = await c.query<Usage>(
    `WITH dates AS (SELECT date_trunc('month',now() AT TIME ZONE 'Africa/Harare') AS start)
     SELECT ${capacityColumns},
       (SELECT count(*)::int FROM appointment_notifications n CROSS JOIN dates
        WHERE n.workspace_id=$1 AND n.channel='email' AND n.provider_id IS NOT NULL
          AND n.first_attempt_at >= (dates.start AT TIME ZONE 'Africa/Harare')
          AND n.first_attempt_at < ((dates.start+interval '1 month') AT TIME ZONE 'Africa/Harare')) AS emails`,
    [workspace],
  );
  return usage;
}

type SubscriptionCapacity = Pick<Usage, "seats" | "branches"> &
  Pick<
    Subscription,
    "status" | "seat_limit" | "branch_limit" | "reception_enabled"
  >;

export type ExpansionLimits = {
  doctor: string | null;
  reservedDoctor: string | null;
  receptionist: string | null;
  branch: string | null;
  service: string | null;
};

export function invitationFeature(role: string, reserved = false) {
  if (role === "doctor") return reserved ? "reservedDoctor" : "doctor";
  if (role === "receptionist") return "receptionist";
  return null;
}

export async function expansionLimits(
  c: Queryable,
  workspace: string,
): Promise<ExpansionLimits> {
  const {
    rows: [plan],
  } = await c.query<SubscriptionCapacity>(
    `SELECT status,seat_limit,branch_limit,reception_enabled,${capacityColumns}
     FROM billing_subscription_access WHERE workspace_id=$1`,
    [workspace],
  );
  // Existing practices keep their current access until their owner enrolls.
  const limits: ExpansionLimits = {
    doctor: null,
    reservedDoctor: null,
    receptionist: null,
    branch: null,
    service: null,
  };
  if (!plan) return limits;

  if (!["active", "trial", "past_due", "grace"].includes(plan.status)) {
    const message =
      "New practitioner seats, reception access, branches and services are paused because this subscription is " +
      plan.status +
      ". The practice owner can review Billing.";
    return {
      doctor: message,
      reservedDoctor: message,
      receptionist: message,
      branch: message,
      service: message,
    };
  }
  if (plan.seat_limit !== null && plan.seats >= plan.seat_limit) {
    const unit =
      plan.seat_limit === 1 ? "practitioner seat" : "practitioner seats";
    limits.doctor = `Your plan includes ${plan.seat_limit} ${unit}. This practice uses ${plan.seats}. Free a seat or change the plan before inviting a practitioner.`;
  }
  if (plan.branch_limit !== null && plan.branches >= plan.branch_limit) {
    const unit = plan.branch_limit === 1 ? "branch" : "branches";
    limits.branch = `Your plan includes ${plan.branch_limit} ${unit}. This practice has ${plan.branches}. Choose a plan with more branches to add another.`;
  }
  if (!plan.reception_enabled) {
    limits.receptionist =
      "Receptionist invitations require a plan that includes reception access.";
  }
  return limits;
}

// Call from a transaction after locking its workspace. Settlement, plan changes,
// invitation activation and capacity expansion serialize on that same row.
export async function requireExpansion(
  c: Queryable,
  workspace: string,
  action: keyof ExpansionLimits,
) {
  const reason = (await expansionLimits(c, workspace))[action];
  if (reason) throw new BookingError(reason);
}
