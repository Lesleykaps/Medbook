import type { PoolClient } from "pg";
import { enqueueEmail } from "./email-outbox";

export async function enqueueAppointmentReminders(c: PoolClient, asOf = new Date()) {
  const appointments = await c.query<{id:string;reference:string;starts_at:Date;owner_user_id:string;
    patient_user_id:string|null;guest_contact_id:string|null}>(`SELECT a.id,a.reference,a.starts_at,w.owner_user_id,
      a.patient_user_id,a.guest_contact_id FROM medbook_v2.appointments a
    JOIN medbook_v2.practitioner_workspaces w ON w.id=a.practitioner_id
    WHERE a.status='confirmed' AND a.starts_at>=$1::timestamptz+interval '23 hours'
      AND a.starts_at<$1::timestamptz+interval '25 hours'`,[asOf]);
  const format = new Intl.DateTimeFormat("en-ZW",{dateStyle:"medium",timeStyle:"short",timeZone:"Africa/Harare"});
  let count = 0;
  for (const item of appointments.rows) {
    const body = `MedBook appointment ${item.reference} is scheduled for ${format.format(item.starts_at)} (Africa/Harare). Sign in or use guest booking recovery to check the current status.`;
    for (const userId of new Set([item.owner_user_id,item.patient_user_id].filter((id):id is string=>Boolean(id)))) {
      const user = await c.query<{email:string;enabled:boolean}>(`SELECT u.email,coalesce(p.email_booking_updates,true) AS enabled
        FROM medbook_v2.users u LEFT JOIN medbook_v2.notification_preferences p ON p.user_id=u.id WHERE u.id=$1`,[userId]);
      if (user.rows[0]?.enabled) {
        await enqueueEmail(c,"reminder",`${item.id}:${item.starts_at.toISOString()}:${userId}`,
          user.rows[0].email,"Upcoming MedBook appointment",body);
        count++;
      }
    }
    if (item.guest_contact_id) {
      const guest = await c.query<{email:string}>("SELECT email FROM medbook_v2.guest_contacts WHERE id=$1",[item.guest_contact_id]);
      await enqueueEmail(c,"reminder",`${item.id}:${item.starts_at.toISOString()}:${item.guest_contact_id}`,
        guest.rows[0].email,"Upcoming MedBook appointment",body);
      count++;
    }
  }
  return count;
}
