import { transaction } from "@/lib/booking/clinic-database";
import { managementAccess } from "./access";
import { BookingError } from "@/lib/booking/operations";
import type { Actor } from "@/lib/booking/types";
export const reportsEnabled = () =>
  process.env.MEDBOOK_PRACTICE_REPORTS === "1";
export async function practiceReport(actor: Actor, days: number) {
  if (!reportsEnabled() || ![7, 30, 90].includes(days))
    throw new BookingError("Choose a supported reporting period.");
  return transaction(async (c) => {
    await managementAccess(actor, c);
    const {
      rows: [range],
    } = await c.query<{ first: string; last: string }>(
      `SELECT (local_day-($1::integer-1))::text first,local_day::text last
      FROM (SELECT (now() AT TIME ZONE 'Africa/Harare')::date local_day) d`,
      [days],
    );
    const params = [actor.workspace, range.first, range.last];
    const period =
      "s.starts_at >= ($2::date::timestamp AT TIME ZONE 'Africa/Harare') AND s.starts_at < (($3::date+1)::timestamp AT TIME ZONE 'Africa/Harare')";
    const { rows: activity } = await c.query<{
      day: string;
      status: string;
      source: string;
      count: number;
    }>(
      `SELECT (s.starts_at AT TIME ZONE 'Africa/Harare')::date::text AS day,a.status,
      COALESCE(b.source,CASE WHEN a.booked_online THEN 'online' ELSE 'unknown' END) source,count(*)::integer count FROM appointments a JOIN schedule_slots s ON s.id=a.slot_id
      LEFT JOIN assisted_bookings b ON (b.workspace_id,b.reference)=(a.workspace_id,a.reference) WHERE a.workspace_id=$1 AND ` +
        period +
        " GROUP BY 1,2,3 ORDER BY 1,2,3",
      params,
    );
    const {
      rows: [capacity],
    } = await c.query<{ published: number; occupied: number }>(
      `SELECT count(*)::integer published,count(*) FILTER(WHERE EXISTS(
      SELECT FROM appointments a WHERE a.workspace_id=s.workspace_id AND a.slot_id=s.id AND a.status IN ('confirmed','completed','checked_in','no_show','pending_review','awaiting_payment')))::integer occupied
      FROM schedule_slots s WHERE s.workspace_id=$1 AND s.published AND NOT s.blocked AND ` +
        period,
      params,
    );
    const { rows: revenue } = await c.query<{
      currency: string;
      agreed: string;
      collected: string;
      refunded: string;
      outstanding: string;
    }>(
      `SELECT p.currency,
      sum(CASE WHEN p.status IN ('due','paid') THEN p.amount_cents ELSE 0 END)::text agreed,
      sum(e.collected)::text collected,sum(e.refunded)::text refunded,
      sum(CASE WHEN p.status='due' THEN greatest(0,p.amount_cents-e.collected+e.refunded) ELSE 0 END)::text outstanding
      FROM appointments a JOIN payments p USING(workspace_id,reference) JOIN schedule_slots s ON s.id=a.slot_id
      CROSS JOIN LATERAL (SELECT COALESCE(sum(cents) FILTER(WHERE kind='collection'),0) collected,COALESCE(sum(cents) FILTER(WHERE kind='refund'),0) refunded
        FROM consultation_entries l WHERE (l.workspace_id,l.reference)=(a.workspace_id,a.reference)) e
      WHERE a.workspace_id=$1 AND p.method='clinic' AND ` +
        period +
        " GROUP BY p.currency ORDER BY p.currency",
      params,
    );
    return { range, activity, capacity, revenue };
  }, true);
}
