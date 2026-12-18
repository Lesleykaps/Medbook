import { createHash, randomBytes } from "node:crypto";
import type { PoolClient } from "pg";
import { z } from "zod";
import { sessionUser } from "./auth";
import { enqueueEmail } from "./email-outbox";

const hash = (value: string) => createHash("sha256").update(value).digest();
const dayInput = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0,10) === value);
const emailInput = z.email().max(320).transform(value => value.trim().toLowerCase());
export const bookingInput = z.object({ slug: z.string().min(2).max(120), serviceId: z.uuid(),
  startsAt: z.iso.datetime({ offset: true }), idempotencyKey: z.uuid(),
  guestName: z.string().trim().min(2).max(160).optional(), guestEmail: emailInput.optional(),
  guestPhone: z.string().trim().max(40).optional() });
export class BookingError extends Error {
  constructor(public code: "invalid" | "unavailable" | "denied" | "expired" | "conflict" | "notice") { super(code); }
}
type Offering = { practitioner_id: string; service_id: string; name: string; duration_minutes: number; fee_minor: number;
  currency: string; public_name: string; booking_notice_hours: number; cancellation_notice_hours: number;
  confirmation_mode: "instant" | "review"; review_window_hours: number; owner_user_id: string };
type ConsultingVenue = { id: string; label: string; address: string; city: string };
export type Appointment = { id: string; reference: string; practitioner_id: string; owner_user_id: string; slug: string;
  service_id: string; patient_user_id: string | null; patient_name: string | null; patient_email: string | null;
  guest_contact_id: string | null; guest_email: string | null; guest_name: string | null; guest_phone: string | null;
  starts_at: Date; ends_at: Date; status: string;
  request_expires_at: Date | null; fee_minor: number; currency: string; service_name: string; policy_snapshot: Record<string,unknown>;
  public_name: string; confirmation_mode: "instant" | "review" };

async function offering(c: PoolClient, slug: string, serviceId: string, lock = false): Promise<Offering> {
  const result = await c.query<Offering>(`SELECT p.id AS practitioner_id,s.id AS service_id,s.name,s.duration_minutes,s.fee_minor,s.currency,
      p.public_name,p.booking_notice_hours,p.cancellation_notice_hours,p.confirmation_mode,p.review_window_hours,p.owner_user_id
    FROM medbook_v2.practitioner_workspaces p
    JOIN medbook_v2.users u ON u.id=p.owner_user_id
    JOIN medbook_v2.professions f ON f.id=p.profession_id AND f.active
    JOIN medbook_v2.services s ON s.practitioner_id=p.id AND s.id=$2 AND s.active
    JOIN medbook_v2.subscriptions sub ON sub.practitioner_id=p.id
    WHERE p.slug=$1 AND p.verification_status='approved' AND p.publication_enabled AND p.suspended_at IS NULL
      AND u.suspended_at IS NULL AND p.accepts_new_patients AND p.public_name IS NOT NULL AND p.title IS NOT NULL
      AND p.profession_id IS NOT NULL AND length(trim(coalesce(p.biography,'')))>=40
      AND ((sub.status='trial_active' AND sub.trial_ends_at>now()) OR (sub.status='active' AND sub.period_ends_at>now()))
      AND EXISTS(SELECT 1 FROM medbook_v2.availability_rules r WHERE r.practitioner_id=p.id)
      AND EXISTS(SELECT 1 FROM medbook_v2.locations l WHERE l.practitioner_id=p.id AND l.active)
    ${lock ? "FOR UPDATE OF p" : ""}`, [slug,serviceId]);
  if (!result.rowCount) throw new BookingError("unavailable");
  return result.rows[0];
}
async function event(c: PoolClient, appointmentId: string, kind: string, actorId: string | null, detail: Record<string,unknown> = {}) {
  await c.query("INSERT INTO medbook_v2.appointment_events(appointment_id,actor_user_id,kind,detail) VALUES($1,$2,$3,$4)",
    [appointmentId,actorId,kind,detail]);
}
async function notify(c: PoolClient, a: Pick<Appointment,"id" | "owner_user_id" | "patient_user_id" | "guest_contact_id">, kind: string) {
  const reference = (await c.query<{reference:string}>("SELECT reference FROM medbook_v2.appointments WHERE id=$1",[a.id])).rows[0].reference;
  const subject = "MedBook appointment update";
  for (const userId of [a.owner_user_id,a.patient_user_id].filter((id): id is string => Boolean(id))) {
    const notice = await c.query<{id:string}>(`INSERT INTO medbook_v2.booking_notifications(appointment_id,recipient_user_id,kind)
      VALUES($1,$2,$3) RETURNING id`,[a.id,userId,kind]);
    const recipient = await c.query<{email:string; enabled:boolean}>(`SELECT u.email,coalesce(p.email_booking_updates,true) AS enabled
      FROM medbook_v2.users u LEFT JOIN medbook_v2.notification_preferences p ON p.user_id=u.id WHERE u.id=$1`,[userId]);
    if (recipient.rows[0]?.enabled) await enqueueEmail(c,"booking",notice.rows[0].id,recipient.rows[0].email,
      subject,`Appointment ${reference} is ${kind.replaceAll("_"," ")}. Sign in to MedBook to review the current details.`);
  }
  if (a.guest_contact_id) {
    const notice = await c.query<{id:string}>(`INSERT INTO medbook_v2.booking_notifications(appointment_id,guest_contact_id,kind)
      VALUES($1,$2,$3) RETURNING id`,[a.id,a.guest_contact_id,kind]);
    const guest = await c.query<{email:string}>("SELECT email FROM medbook_v2.guest_contacts WHERE id=$1",[a.guest_contact_id]);
    await enqueueEmail(c,"booking",notice.rows[0].id,guest.rows[0].email,subject,
      `Appointment ${reference} is ${kind.replaceAll("_"," ")}. Use guest booking recovery with your email and reference to review it.`);
  }
}
export async function expireRequests(c: PoolClient) {
  const result = await c.query<{ id: string; owner_user_id: string; patient_user_id: string | null; guest_contact_id: string | null }>(
    `UPDATE medbook_v2.appointments a SET status='expired',updated_at=now()
     FROM medbook_v2.practitioner_workspaces p WHERE a.practitioner_id=p.id AND a.status='pending'
       AND a.request_expires_at<=now() RETURNING a.id,p.owner_user_id,a.patient_user_id,a.guest_contact_id`);
  for (const item of result.rows) { await event(c,item.id,"expired",null); await notify(c,item,"expired"); }
}
export async function availableSlots(c: PoolClient, slug: string, serviceId: string, day: string, excludeId?: string, durationOverride?: number) {
  const date = dayInput.parse(day);
  const item = await offering(c,slug,z.uuid().parse(serviceId));
  const duration = durationOverride ?? item.duration_minutes;
  if (!Number.isInteger(duration) || duration < 5 || duration > 480) throw new BookingError("invalid");
  const slots = await c.query<{ starts_at: Date; ends_at: Date }>(
    `SELECT slot.starts_at,slot.starts_at+make_interval(mins=>$2) AS ends_at
     FROM medbook_v2.availability_rules r
     CROSS JOIN LATERAL generate_series(
       ($3::date+r.starts_local) AT TIME ZONE 'Africa/Harare',
       (($3::date+r.ends_local) AT TIME ZONE 'Africa/Harare')-make_interval(mins=>$2),
       interval '30 minutes') AS slot(starts_at)
     WHERE r.practitioner_id=$1 AND r.weekday=extract(isodow FROM $3::date)
       AND slot.starts_at>=now()+make_interval(hours=>$4)
       AND slot.starts_at<now()+interval '60 days'
       AND NOT EXISTS(SELECT 1 FROM medbook_v2.availability_exceptions e WHERE e.practitioner_id=$1
         AND e.kind='closed' AND tstzrange(e.starts_at,e.ends_at,'[)') &&
           tstzrange(slot.starts_at,slot.starts_at+make_interval(mins=>$2),'[)'))
       AND NOT EXISTS(SELECT 1 FROM medbook_v2.appointments a WHERE a.practitioner_id=$1
         AND a.status IN ('pending','confirmed') AND a.id IS DISTINCT FROM $5::uuid
         AND tstzrange(a.starts_at,a.ends_at,'[)') &&
           tstzrange(slot.starts_at,slot.starts_at+make_interval(mins=>$2),'[)'))
     ORDER BY slot.starts_at LIMIT 50`, [item.practitioner_id,duration,date,item.booking_notice_hours,excludeId ?? null]);
  return { offering: item, slots: slots.rows.map(row => ({ startsAt: row.starts_at.toISOString(), endsAt: row.ends_at.toISOString() })) };
}
function fingerprint(data: z.output<typeof bookingInput>) {
  return createHash("sha256").update(JSON.stringify([data.slug,data.serviceId,data.startsAt,data.guestEmail ?? null])).digest("hex");
}
export async function issueGuestChallenge(c: PoolClient, appointmentId: string) {
  const token = randomBytes(32).toString("base64url");
  await c.query(`INSERT INTO medbook_v2.guest_booking_challenges(appointment_id,token_hash,expires_at)
    VALUES($1,$2,now()+interval '30 minutes')`,[appointmentId,hash(token)]);
  return token;
}
export async function createBooking(c: PoolClient, input: z.input<typeof bookingInput>, patientToken?: string) {
  const data = bookingInput.parse(input);
  await expireRequests(c);
  const user = patientToken ? await sessionUser(c,patientToken) : null;
  if (patientToken && !user?.patient) throw new BookingError("denied");
  if (!user && (!data.guestName || !data.guestEmail)) throw new BookingError("invalid");
  await c.query("SELECT pg_advisory_xact_lock(hashtext($1))",[data.idempotencyKey]);
  const prior = await c.query<Appointment & { request_fingerprint: string }>(
    `SELECT a.*,g.email AS guest_email,a.policy_snapshot->>'requestFingerprint' AS request_fingerprint,
      p.owner_user_id,p.public_name,p.confirmation_mode,p.slug
     FROM medbook_v2.appointments a JOIN medbook_v2.practitioner_workspaces p ON p.id=a.practitioner_id
     LEFT JOIN medbook_v2.guest_contacts g ON g.id=a.guest_contact_id WHERE a.idempotency_key=$1`,[data.idempotencyKey]);
  if (prior.rowCount) {
    const old = prior.rows[0];
    if (old.request_fingerprint !== fingerprint(data) || (user ? old.patient_user_id !== user.id : old.guest_email !== data.guestEmail))
      throw new BookingError("conflict");
    return { appointment: old, guestToken: user ? null : await issueGuestChallenge(c,old.id), guestEmail: old.guest_email };
  }
  const selected = await offering(c,data.slug,data.serviceId,true);
  const venue = await c.query<ConsultingVenue>(`SELECT id,label,address,city FROM medbook_v2.locations
    WHERE practitioner_id=$1 AND active ORDER BY city,label,id LIMIT 1`,[selected.practitioner_id]);
  if (!venue.rowCount) throw new BookingError("unavailable");
  const day = new Intl.DateTimeFormat("en-CA",{ timeZone: "Africa/Harare", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(data.startsAt));
  const slots = await availableSlots(c,data.slug,data.serviceId,day);
  if (!slots.slots.some(slot => slot.startsAt === new Date(data.startsAt).toISOString())) throw new BookingError("unavailable");
  const guest = user ? null : await c.query<{ id: string }>(
    "INSERT INTO medbook_v2.guest_contacts(email,name,phone) VALUES($1,$2,$3) RETURNING id",
    [data.guestEmail,data.guestName,data.guestPhone || null]);
  const status = selected.confirmation_mode === "instant" ? "confirmed" : "pending";
  const reference = `MBV2-${randomBytes(10).toString("hex").toUpperCase()}`;
  const result = await c.query<Appointment>(
    `INSERT INTO medbook_v2.appointments(reference,practitioner_id,service_id,patient_user_id,guest_contact_id,location_id,
      starts_at,ends_at,status,fee_minor,currency,service_name,policy_snapshot,idempotency_key,request_expires_at)
     VALUES($1,$2,$3,$4,$5,$6,$7,$7::timestamptz+make_interval(mins=>$8),$9,$10,$11,$12,$13,$14,
       CASE WHEN $9='pending' THEN LEAST(now()+make_interval(hours=>$15),$7::timestamptz-interval '1 hour') END)
     RETURNING *`,[reference,selected.practitioner_id,selected.service_id,user?.id ?? null,guest?.rows[0].id ?? null,
      venue.rows[0].id,data.startsAt,selected.duration_minutes,status,selected.fee_minor,selected.currency,selected.name,
      { requestFingerprint: fingerprint(data), cancellationNoticeHours: selected.cancellation_notice_hours,
        confirmationMode: selected.confirmation_mode, durationMinutes: selected.duration_minutes,
        consultingVenue: { label: venue.rows[0].label, address: venue.rows[0].address, city: venue.rows[0].city } },data.idempotencyKey,selected.review_window_hours]);
  const appointment = { ...result.rows[0], owner_user_id: selected.owner_user_id, public_name: selected.public_name,
    confirmation_mode: selected.confirmation_mode, guest_email: data.guestEmail ?? null };
  await event(c,appointment.id,status === "pending" ? "requested" : "confirmed",user?.id ?? null);
  await notify(c,appointment,status);
  return { appointment, guestToken: user ? null : await issueGuestChallenge(c,appointment.id), guestEmail: data.guestEmail ?? null };
}
export async function redeemGuestChallenge(c: PoolClient, token: string) {
  const result = await c.query<{ appointment_id: string }>(
    `UPDATE medbook_v2.guest_booking_challenges SET consumed_at=now()
     WHERE token_hash=$1 AND consumed_at IS NULL AND expires_at>now() RETURNING appointment_id`,[hash(token)]);
  if (!result.rowCount) throw new BookingError("expired");
  const session = randomBytes(32).toString("base64url");
  await c.query(`INSERT INTO medbook_v2.guest_booking_sessions(appointment_id,token_hash,expires_at)
    VALUES($1,$2,now()+interval '7 days')`,[result.rows[0].appointment_id,hash(session)]);
  return session;
}
export async function requestGuestRecovery(c: PoolClient, reference: string, address: string) {
  const email = emailInput.parse(address);
  const attemptKey = hash(`guest-recovery:${reference.trim().toUpperCase()}:${email}`);
  const attempts = await c.query<{ attempts: number }>(`INSERT INTO medbook_v2.auth_attempts(key_hash,attempts) VALUES($1,1)
    ON CONFLICT(key_hash) DO UPDATE SET attempts=CASE WHEN medbook_v2.auth_attempts.window_start<now()-interval '15 minutes'
    THEN 1 ELSE medbook_v2.auth_attempts.attempts+1 END,
    window_start=CASE WHEN medbook_v2.auth_attempts.window_start<now()-interval '15 minutes'
    THEN now() ELSE medbook_v2.auth_attempts.window_start END RETURNING attempts`,[attemptKey]);
  if (attempts.rows[0].attempts > 5) return null;
  const result = await c.query<{ id: string }>(
    `SELECT a.id FROM medbook_v2.appointments a JOIN medbook_v2.guest_contacts g ON g.id=a.guest_contact_id
     WHERE a.reference=$1 AND g.email=$2`,[reference.trim().toUpperCase(),email]);
  if (!result.rowCount) return null;
  return { token: await issueGuestChallenge(c,result.rows[0].id), email };
}
async function appointment(c: PoolClient, reference: string) {
  const result = await c.query<Appointment>(
    `SELECT a.*,p.owner_user_id,p.public_name,p.confirmation_mode,p.slug,g.email AS guest_email,g.name AS guest_name,
      g.phone AS guest_phone,u.name AS patient_name,u.email AS patient_email
     FROM medbook_v2.appointments a JOIN medbook_v2.practitioner_workspaces p ON p.id=a.practitioner_id
     LEFT JOIN medbook_v2.guest_contacts g ON g.id=a.guest_contact_id
     LEFT JOIN medbook_v2.users u ON u.id=a.patient_user_id WHERE a.reference=$1 FOR UPDATE OF a`,
    [reference.trim().toUpperCase()]);
  if (!result.rowCount) throw new BookingError("denied");
  return result.rows[0];
}
export async function authorizedAppointment(c: PoolClient, reference: string, patientToken?: string, guestToken?: string) {
  const a = await appointment(c,reference);
  const user = patientToken ? await sessionUser(c,patientToken) : null;
  if (user?.id === a.patient_user_id || user?.id === a.owner_user_id) return { appointment: a, userId: user.id, practitioner: user.id === a.owner_user_id };
  if (guestToken && a.guest_contact_id) {
    const session = await c.query(`SELECT 1 FROM medbook_v2.guest_booking_sessions
      WHERE appointment_id=$1 AND token_hash=$2 AND expires_at>now() AND revoked_at IS NULL`,[a.id,hash(guestToken)]);
    if (session.rowCount) return { appointment: a, userId: null, practitioner: false };
  }
  throw new BookingError("denied");
}
export async function guestSessionAppointment(c: PoolClient, guestToken: string) {
  const result = await c.query<{ reference: string }>(`SELECT a.reference FROM medbook_v2.guest_booking_sessions s
    JOIN medbook_v2.appointments a ON a.id=s.appointment_id
    WHERE s.token_hash=$1 AND s.expires_at>now() AND s.revoked_at IS NULL`,[hash(guestToken)]);
  if (!result.rowCount) throw new BookingError("denied");
  return (await authorizedAppointment(c,result.rows[0].reference,undefined,guestToken)).appointment;
}
export async function changeBooking(c: PoolClient, reference: string, action: "cancel" | "reschedule" | "accept" | "decline" | "complete" | "no_show",
  patientToken?: string, guestToken?: string, startsAt?: string) {
  await expireRequests(c);
  const { appointment: a, userId, practitioner } = await authorizedAppointment(c,reference,patientToken,guestToken);
  if (action === "accept" || action === "decline") {
    if (!practitioner || a.status !== "pending" || (a.request_expires_at && a.request_expires_at <= new Date())) throw new BookingError("denied");
    const status = action === "accept" ? "confirmed" : "declined";
    await c.query("UPDATE medbook_v2.appointments SET status=$2,request_expires_at=NULL,updated_at=now() WHERE id=$1",[a.id,status]);
    await event(c,a.id,status,userId); await notify(c,a,status);
    return status;
  }
  if (action === "complete" || action === "no_show") {
    if (!practitioner || a.status !== "confirmed" || a.starts_at > new Date()) throw new BookingError("denied");
    const status = action === "complete" ? "completed" : "no_show";
    await c.query("UPDATE medbook_v2.appointments SET status=$2,updated_at=now() WHERE id=$1",[a.id,status]);
    await event(c,a.id,status,userId); await notify(c,a,status);
    return status;
  }
  if (!(["pending","confirmed"].includes(a.status))) throw new BookingError("conflict");
  const notice = Number(a.policy_snapshot.cancellationNoticeHours ?? 24);
  if (!practitioner && a.starts_at.getTime() < Date.now() + notice * 3600000) throw new BookingError("notice");
  if (action === "cancel") {
    await c.query("UPDATE medbook_v2.appointments SET status='cancelled',request_expires_at=NULL,updated_at=now() WHERE id=$1",[a.id]);
    await event(c,a.id,"cancelled",userId); await notify(c,a,"cancelled");
    return "cancelled";
  }
  if (!startsAt || !z.iso.datetime({ offset: true }).safeParse(startsAt).success) throw new BookingError("invalid");
  const service = await c.query<{ id: string }>("SELECT service_id AS id FROM medbook_v2.appointments WHERE id=$1",[a.id]);
  const slug = await c.query<{ slug: string }>("SELECT slug FROM medbook_v2.practitioner_workspaces WHERE id=$1 FOR UPDATE",[a.practitioner_id]);
  const selected = await offering(c,slug.rows[0].slug,service.rows[0].id);
  const next = new Date(startsAt).toISOString();
  const duration = Number(a.policy_snapshot.durationMinutes);
  const localDay = new Intl.DateTimeFormat("en-CA",{ timeZone: "Africa/Harare", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(next));
  const slots = await availableSlots(c,slug.rows[0].slug,service.rows[0].id,localDay,a.id,duration);
  if (!slots.slots.some(slot => slot.startsAt === next)) throw new BookingError("unavailable");
  const status = selected.confirmation_mode === "instant" ? "confirmed" : "pending";
  await c.query(`UPDATE medbook_v2.appointments SET starts_at=$2,ends_at=$2::timestamptz+make_interval(mins=>$3),
    status=$4,request_expires_at=CASE WHEN $4='pending' THEN LEAST(now()+make_interval(hours=>$5),$2::timestamptz-interval '1 hour') END,
    updated_at=now() WHERE id=$1`,[a.id,next,duration,status,selected.review_window_hours]);
  await event(c,a.id,"rescheduled",userId,{ from: a.starts_at.toISOString(), to: next, status });
  await notify(c,a,"rescheduled");
  return status;
}
export async function appointmentsForUser(c: PoolClient, token: string) {
  const user = await sessionUser(c,token);
  if (!user) throw new BookingError("denied");
  if (!user.patient && !user.practitioner) throw new BookingError("denied");
  const result = await c.query<Appointment>(`SELECT a.*,p.owner_user_id,p.public_name,p.confirmation_mode,p.slug,
    g.email AS guest_email,g.name AS guest_name,g.phone AS guest_phone,u.name AS patient_name,u.email AS patient_email
    FROM medbook_v2.appointments a JOIN medbook_v2.practitioner_workspaces p ON p.id=a.practitioner_id
    LEFT JOIN medbook_v2.guest_contacts g ON g.id=a.guest_contact_id
    LEFT JOIN medbook_v2.users u ON u.id=a.patient_user_id
    WHERE ${user.practitioner ? "p.owner_user_id=$1" : "a.patient_user_id=$1"} ORDER BY a.starts_at DESC LIMIT 200`,[user.id]);
  return { user, appointments: result.rows };
}
export async function appointmentHistory(c: PoolClient, appointmentId: string) {
  return (await c.query<{ kind: string; created_at: Date; detail: Record<string,unknown> }>(
    "SELECT kind,created_at,detail FROM medbook_v2.appointment_events WHERE appointment_id=$1 ORDER BY id",[appointmentId])).rows;
}
export async function notificationsForUser(c: PoolClient, userId: string) {
  return (await c.query<{ id: string; kind: string; created_at: Date; reference: string; read_at: Date | null }>(
    `SELECT n.id,n.kind,n.created_at,n.read_at,a.reference FROM medbook_v2.booking_notifications n
     JOIN medbook_v2.appointments a ON a.id=n.appointment_id
     WHERE n.recipient_user_id=$1 ORDER BY n.created_at DESC LIMIT 20`,[userId])).rows;
}
export async function notificationPreference(c: PoolClient, userId: string) {
  const result = await c.query<{ email_booking_updates: boolean }>(
    "SELECT email_booking_updates FROM medbook_v2.notification_preferences WHERE user_id=$1",[userId]);
  return result.rows[0]?.email_booking_updates ?? true;
}
