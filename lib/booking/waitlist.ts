import { transaction } from "./clinic-database";
import { BookingError } from "./operations";
import { checkoutOfferingFor } from "./store";
import type { Actor } from "./types";
export const waitlistEnabled = () => process.env.MEDBOOK_WAITLIST === "1";
function requirePatient(actor: Actor) {
  if (!waitlistEnabled() || actor.role !== "patient")
    throw new BookingError("Waitlist unavailable.");
}
export async function joinWaitlist(actor: Actor, slug: string, days: number) {
  requirePatient(actor);
  if (![7, 14, 30].includes(days))
    throw new BookingError("Select a waiting period.");
  await transaction(async (c) => {
    const offering = await checkoutOfferingFor(actor, slug, c);
    if (!offering) throw new BookingError("This service is unavailable.");
    await c.query(
      `INSERT INTO patient_waitlists(workspace_id,account_id,doctor_id,service_id,until_at)
      VALUES ($1,$2,$3,$4,statement_timestamp()+make_interval(days=>$5))
      ON CONFLICT (workspace_id,account_id,doctor_id,service_id) DO UPDATE SET joined_at=EXCLUDED.joined_at,until_at=EXCLUDED.until_at
      WHERE patient_waitlists.until_at<=statement_timestamp()`,
      [
        actor.workspace,
        actor.account,
        offering.doctorId,
        offering.serviceId,
        days,
      ],
    );
  });
}
export async function leaveWaitlist(
  actor: Actor,
  doctor: string,
  service: string,
) {
  requirePatient(actor);
  await transaction((c) =>
    c.query(
      "DELETE FROM patient_waitlists WHERE workspace_id=$1 AND account_id=$2 AND doctor_id=$3 AND service_id=$4",
      [actor.workspace, actor.account, doctor, service],
    ),
  );
}
export async function waitlistFor(actor: Actor) {
  requirePatient(actor);
  return transaction(async (c) => {
    await c.query("SELECT medbook_refresh_waitlists($1,$2)", [
      actor.workspace,
      actor.account,
    ]);
    const { rows } = await c.query<{
      doctor_id: string;
      service_id: string;
      doctor: string;
      service: string;
      slug: string;
      until_at: Date;
      slot: string | null;
      starts_at: Date | null;
    }>(
      `
      SELECT w.doctor_id,w.service_id,a.name doctor,v.name service,p.slug,w.until_at,o.slot,o.starts_at
      FROM patient_waitlists w JOIN doctors d ON (d.workspace_id,d.id)=(w.workspace_id,w.doctor_id)
      JOIN accounts a ON (a.workspace_id,a.id)=(d.workspace_id,d.id)
      JOIN visit_types v ON (v.workspace_id,v.id)=(w.workspace_id,w.service_id)
      JOIN doctor_profiles p ON (p.workspace_id,p.doctor_id,p.visit_type_id)=(w.workspace_id,w.doctor_id,w.service_id)
      LEFT JOIN LATERAL (SELECT s.id::text slot,s.starts_at FROM waitlist_openings n JOIN practice_slot_options s ON s.id=n.slot_id
        WHERE (n.workspace_id,n.account_id,n.doctor_id,n.service_id)=(w.workspace_id,w.account_id,w.doctor_id,w.service_id)
        AND s.offered AND s.free AND s.starts_at>now() AND s.starts_at<=w.until_at
        AND medbook_credential_eligible(d.workspace_id,d.clinic_id,d.id) AND medbook_patient_can_discover(w.workspace_id,w.account_id,d.id)
        ORDER BY s.starts_at LIMIT 1) o ON true
      WHERE w.workspace_id=$1 AND w.account_id=$2 AND w.until_at>now() ORDER BY w.until_at,w.doctor_id,w.service_id`,
      [actor.workspace, actor.account],
    );
    return rows;
  });
}
