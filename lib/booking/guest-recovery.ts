import { randomBytes } from "node:crypto";
import { transaction, db } from "./service-database";
import { tokenDigest } from "./identity";
import { allowIdentityRequest, identityMailMode, sendIdentityMessage } from "./identity-mail";
import { matchesPilotInbox, resendPilotInbox } from "./email.mjs";
import { registrationEmail } from "./patient-registration";
import type { appointmentStatusLabels } from "./types";

export const guestRecoveryCookie = "medbook_guest_booking";
export const guestRecoveryPath = "/access/guest-booking";
export const guestViewSeconds = 15 * 60;
const validToken = /^[a-f0-9]{64}$/;

type GuestRecoveryMail = NonNullable<ReturnType<typeof identityMailMode>> & {
  pilotInbox?: string;
};

export function guestRecoveryMail(host: string | null): GuestRecoveryMail | null {
  if (process.env.MEDBOOK_GUEST_RECOVERY !== "1") return null;
  if (process.env.VERCEL === "1" && process.env.VERCEL_ENV !== "production") {
    const canonical = process.env.VERCEL_URL;
    const pilotInbox = resendPilotInbox(process.env);
    if (process.env.VERCEL_ENV !== "preview" ||
        process.env.MEDBOOK_EMAIL_MODE !== "resend-test" ||
        !canonical || canonical !== host ||
        !/^medbook-pilot-staging-[a-z0-9-]+\.vercel\.app$/.test(canonical) ||
        !pilotInbox) return null;
    return { mode: "resend", origin: "https://" + canonical, pilotInbox };
  }
  const mail = identityMailMode(host);
  return mail && new URL(mail.origin).host === host ? mail : null;
}

// Contact was recorded when a fresh isolated guest identity was created.
// Do not use notification_email (which can be supplied separately), clinic
// contact fields, or a login address. Recheck eligibility on every read.
const eligibleBooking = `
  FROM appointments ap
  JOIN accounts acct ON (acct.workspace_id,acct.id)=(ap.workspace_id,ap.patient_id)
  JOIN pilot_logins l ON (l.workspace_id,l.account_id)=(ap.workspace_id,ap.patient_id)
  JOIN patient_preferences p ON (p.workspace_id,p.account_id)=(ap.workspace_id,ap.patient_id)
  JOIN patient_clinic_memberships m ON (m.workspace_id,m.account_id)=(ap.workspace_id,ap.patient_id)
  JOIN schedule_slots s ON (s.workspace_id,s.id)=(ap.workspace_id,ap.slot_id)
  JOIN doctors d ON (d.workspace_id,d.id)=(s.workspace_id,s.doctor_id)
  JOIN clinics c ON (c.workspace_id,c.id)=(d.workspace_id,d.clinic_id)
`;
const guestOnly = `
  ap.booked_online AND acct.role='patient' AND acct.disabled_at IS NULL
  AND l.email='guest-' || ap.patient_id || '@guest.medbook.invalid'
  AND l.password_hash IS NULL AND l.email_verified_at IS NULL AND l.invite_hash IS NULL
  AND (m.login_workspace,m.login_account,m.entry_clinic_id)=(ap.workspace_id,ap.patient_id,d.clinic_id)
`;

export async function issueGuestRecovery(emailInput: string, refInput: string) {
  const email = emailInput.trim().toLowerCase();
  const reference = refInput.trim().toUpperCase();
  if (!registrationEmail.safeParse(email).success ||
      email.endsWith("@guest.medbook.invalid") || !/^MB-[A-F0-9]{12}$/.test(reference))
    return null;
  return transaction(async (client) => {
    if (!(await allowIdentityRequest(client, "guest-recovery/total", 120))) return null;
    if (!(await allowIdentityRequest(client, "guest-recovery/email/" + tokenDigest(email), 5))) return null;
    if (!(await allowIdentityRequest(client, "guest-recovery/ref/" + tokenDigest(reference), 5))) return null;
    await client.query("DELETE FROM patient_identity_rate WHERE window_start<now()-interval '1 day'");
    await client.query("DELETE FROM guest_booking_access WHERE expires_at<=clock_timestamp()");
    const code = randomBytes(32).toString("hex");
    const result = await client.query(
      `WITH matches AS (
         SELECT ap.workspace_id,ap.reference,ap.patient_id,p.guest_contact_email
         ${eligibleBooking} WHERE ap.reference=$1 AND p.guest_contact_email=$2 AND ${guestOnly}
         LIMIT 2
       )
       INSERT INTO guest_booking_access(digest,workspace_id,reference,patient_id,contact_digest,expires_at)
       SELECT $3,m.workspace_id,m.reference,m.patient_id,encode(sha256(convert_to(m.guest_contact_email,'UTF8')),'hex'),clock_timestamp()+interval '30 minutes'
       FROM matches m WHERE (SELECT count(*) FROM matches)=1`,
      [reference, email, tokenDigest(code)],
    );
    return result.rowCount ? { email, code } : null;
  });
}

export async function sendGuestRecovery(
  email: string,
  reference: string,
  mail: NonNullable<ReturnType<typeof guestRecoveryMail>>,
) {
  if (mail.mode === "preview" && !email.trim().toLowerCase().endsWith("@example.test")) return;
  if (mail.pilotInbox && !matchesPilotInbox(email, mail.pilotInbox)) return;
  const issued = await issueGuestRecovery(email, reference);
  if (!issued) return;
  const url = new URL(guestRecoveryPath + "/open", mail.origin);
  url.hash = "code=" + issued.code;
  await sendIdentityMessage(mail, "guest-booking-recovery", issued, url, "Open your guest booking in MedBook");
}

export async function openGuestBooking(code: string) {
  if (!validToken.test(code)) return null;
  const token = randomBytes(32).toString("hex");
  const result = await db().query(
    `UPDATE guest_booking_access g
     SET digest=$2,opened=true,expires_at=clock_timestamp()+make_interval(secs=>$3::integer)
     WHERE g.digest=$1 AND NOT g.opened AND g.expires_at>clock_timestamp()
     AND EXISTS (SELECT 1 ${eligibleBooking}
       WHERE (ap.workspace_id,ap.reference,ap.patient_id)=(g.workspace_id,g.reference,g.patient_id)
       AND encode(sha256(convert_to(p.guest_contact_email,'UTF8')),'hex')=g.contact_digest
       AND ${guestOnly})
     RETURNING 1`,
    [tokenDigest(code), tokenDigest(token), guestViewSeconds],
  );
  return result.rowCount ? token : null;
}

export async function guestBookingFor(token?: string) {
  if (!token || !validToken.test(token)) return null;
  const { rows: [row] } = await db().query<{
    reference: string;
    status: keyof typeof appointmentStatusLabels;
    starts_at: string;
    clinic: string;
  }>(
    `SELECT ap.reference,ap.status,s.starts_at::text,c.name AS clinic ${eligibleBooking}
     JOIN guest_booking_access g ON
       (ap.workspace_id,ap.reference,ap.patient_id)=(g.workspace_id,g.reference,g.patient_id)
       AND encode(sha256(convert_to(p.guest_contact_email,'UTF8')),'hex')=g.contact_digest
     WHERE g.digest=$1 AND g.opened AND g.expires_at>clock_timestamp() AND ${guestOnly}`,
    [tokenDigest(token)],
  );
  return row ?? null;
}

export async function closeGuestBooking(token?: string) {
  if (!token || !validToken.test(token)) return;
  await db().query("DELETE FROM guest_booking_access WHERE digest=$1 AND opened", [tokenDigest(token)]);
}
