import { randomUUID } from "node:crypto";
import { z } from "zod";
import { db, transaction } from "./clinic-database";
import { appointmentOperation, BookingError } from "./operations";
import { reserveVisit, emailModeFor, cancel, reschedule } from "./store";
import { patientPhone } from "./patient-fields";
import {
  validDay,
  reasonLabels,
  type AssistedInput,
  type DeskCommand,
  type DeskContact,
  type DeskService,
  type DeskTime,
  type DeskVisit,
} from "./reception-types";
import type { Actor } from "./types";

function requireDesk(actor: Actor) {
  if (actor.role !== "receptionist")
    throw new BookingError("Reception access required.");
}
const scopeFrom =
  "FROM reception_scope r JOIN clinics c ON (c.workspace_id,c.id)=(r.workspace_id,r.clinic_id)";
export async function receptionClinic(actor: Actor) {
  requireDesk(actor);
  const { rows } = await db().query<{
    id: string;
    name: string;
    whatsapp: boolean;
  }>(
    `SELECT c.id,c.name,COALESCE(o.whatsapp,false) whatsapp ${scopeFrom}
    LEFT JOIN clinic_intake_options o ON (o.workspace_id,o.clinic_id)=(c.workspace_id,c.id) WHERE r.workspace_id=$1 AND r.account_id=$2`,
    [actor.workspace, actor.account],
  );
  return rows[0] ?? null;
}
export async function receptionServices(actor: Actor) {
  requireDesk(actor);
  const { rows } = await db().query<DeskService>(
    `SELECT p.slug,a.name doctor,v.name visit,v.fee_cents fee,v.minutes,COALESCE(k.booking_mode,'instant') booking_mode,c.request_hours FROM reception_scope r
    JOIN doctors d ON (d.workspace_id,d.clinic_id)=(r.workspace_id,r.clinic_id) JOIN accounts a ON (a.workspace_id,a.id)=(d.workspace_id,d.id)
    JOIN doctor_profiles p ON (p.workspace_id,p.doctor_id)=(d.workspace_id,d.id) JOIN visit_types v ON (v.workspace_id,v.id)=(p.workspace_id,p.visit_type_id)
    JOIN clinics c ON (c.workspace_id,c.id)=(d.workspace_id,d.clinic_id)
    LEFT JOIN doctor_calendars k ON (k.workspace_id,k.doctor_id)=(d.workspace_id,d.id)
    WHERE r.workspace_id=$1 AND r.account_id=$2 ORDER BY a.name,v.name`,
    [actor.workspace, actor.account],
  );
  return rows;
}
export async function receptionTimes(
  actor: Actor,
  slug: string,
): Promise<DeskTime[]> {
  requireDesk(actor);
  const { rows } = await db().query(
    `SELECT s.id,s.starts_at FROM reception_scope r JOIN doctors d ON (d.workspace_id,d.clinic_id)=(r.workspace_id,r.clinic_id)
    JOIN doctor_profiles p ON (p.workspace_id,p.doctor_id)=(d.workspace_id,d.id) JOIN practice_slot_options s ON (s.workspace_id,s.visit_type_id)=(p.workspace_id,p.visit_type_id)
    WHERE r.workspace_id=$1 AND r.account_id=$2 AND p.slug=$3 AND s.offered AND s.free ORDER BY s.starts_at`,
    [actor.workspace, actor.account, slug],
  );
  return rows.map((s) => ({ id: s.id, at: s.starts_at.toISOString() }));
}
export async function findReceptionPatients(
  actor: Actor,
  input: string,
): Promise<DeskContact[]> {
  requireDesk(actor);
  if (typeof input !== "string") return [];
  const term = input.trim();
  if (term.length < 2 || term.length > 100) return [];
  const phone = patientPhone(term) || null;
  const { rows } = await db().query<DeskContact>(
    `SELECT a.id,a.name,right(nullif(p.phone,''),4) phone_hint,l.email_verified_at IS NOT NULL verified FROM reception_scope r
    JOIN clinic_patients cp ON (cp.workspace_id,cp.clinic_id)=(r.workspace_id,r.clinic_id) JOIN accounts a ON (a.workspace_id,a.id)=(cp.workspace_id,cp.patient_id)
    LEFT JOIN patient_preferences p ON (p.workspace_id,p.account_id)=(a.workspace_id,a.id) LEFT JOIN clinic_patient_contacts l ON (l.workspace_id,l.account_id)=(a.workspace_id,a.id)
    WHERE r.workspace_id=$1 AND r.account_id=$2 AND a.role='patient' AND (position(lower($3) in lower(a.name))>0 OR p.phone=$4) ORDER BY a.name,a.id LIMIT 12`,
    [actor.workspace, actor.account, term, phone],
  );
  return rows;
}
const assistedInput = z.object({
  key: z.guid(),
  slot: z.string().regex(/^\d{1,18}$/),
  service: z.string().min(1).max(100),
  expectedBookingPolicy: z.string().max(16).optional(),
  expectedService: z
    .object({ name: z.string().max(200), minutes: z.number().int() })
    .optional(),
  fee: z.number().int().nonnegative(),
  source: z.enum(["phone", "walk_in", "whatsapp"]),
  email: z.boolean(),
  patient: z.string().max(180),
  name: z.string().max(200),
  phone: z.string().max(40),
  distinct: z.boolean(),
});
export async function assistedBooking(actor: Actor, input: AssistedInput) {
  requireDesk(actor);
  if (!assistedInput.safeParse(input).success)
    throw new BookingError(
      "Review the booking details and choose an available time.",
    );
  const name = input.name.trim().replace(/\s+/g, " "),
    phone = patientPhone(input.phone);
  if (!input.patient && (!name || name.length > 100 || !phone))
    throw new BookingError(
      "Choose a patient and time, or enter a name and valid Zimbabwean phone number.",
    );
  return appointmentOperation(
    actor,
    input.key,
    [
      "assisted",
      input.patient,
      name,
      phone,
      input.service,
      input.slot,
      input.fee,
      input.source,
      input.email,
      input.distinct,
      ...(input.expectedBookingPolicy === undefined ? [] : [input.expectedBookingPolicy]),
      ...(input.expectedService
        ? [input.expectedService.name, input.expectedService.minutes]
        : []),
    ],
    async (client) => {
      const scoped = await client.query(
        `SELECT r.clinic_id,COALESCE(o.whatsapp,false) whatsapp FROM reception_scope r LEFT JOIN clinic_intake_options o USING(workspace_id,clinic_id)
      WHERE r.workspace_id=$1 AND r.account_id=$2`,
        [actor.workspace, actor.account],
      );
      const clinic = scoped.rows[0];
      if (!clinic || (input.source === "whatsapp" && !clinic.whatsapp))
        throw new BookingError(
          "This booking channel is unavailable at your clinic.",
        );
      let patient = input.patient;
      if (!patient) {
        await client.query(
          "SELECT pg_advisory_xact_lock(hashtextextended($1,0))",
          [actor.workspace + "/" + clinic.clinic_id + "/intake"],
        );
        const match = await client.query(
          `SELECT a.name,p.phone FROM clinic_patients cp JOIN accounts a ON (a.workspace_id,a.id)=(cp.workspace_id,cp.patient_id)
        LEFT JOIN patient_preferences p ON (p.workspace_id,p.account_id)=(a.workspace_id,a.id)
        WHERE cp.workspace_id=$1 AND cp.clinic_id=$2 AND (lower(a.name)=lower($3) OR p.phone=$4)`,
          [actor.workspace, clinic.clinic_id, name, phone],
        );
        if (match.rows.some((m) => m.phone === phone))
          throw new BookingError(
            "A patient at this clinic already uses that phone. Search for the number and confirm who is booking.",
          );
        if (match.rowCount && !input.distinct)
          throw new BookingError(
            "A patient at this clinic has the same name. Check the existing contact or confirm they are different people.",
          );
        patient = "contact-" + randomUUID();
        await client.query("INSERT INTO accounts VALUES ($1,$2,'patient',$3)", [
          actor.workspace,
          patient,
          name,
        ]);
        await client.query(
          "INSERT INTO patient_preferences(workspace_id,account_id,phone) VALUES ($1,$2,$3)",
          [actor.workspace, patient, phone],
        );
        await client.query("INSERT INTO clinic_patients VALUES($1,$2,$3)", [
          actor.workspace,
          clinic.clinic_id,
          patient,
        ]);
      }
      const contact = await client.query(
        `SELECT CASE WHEN l.email_verified_at IS NOT NULL THEN l.email END email FROM clinic_patients cp
      JOIN accounts a ON (a.workspace_id,a.id)=(cp.workspace_id,cp.patient_id)
      LEFT JOIN clinic_patient_contacts l ON (l.workspace_id,l.account_id)=(a.workspace_id,a.id) WHERE cp.workspace_id=$1 AND cp.clinic_id=$2 AND cp.patient_id=$3 AND a.role='patient' FOR SHARE OF cp`,
        [actor.workspace, clinic.clinic_id, patient],
      );
      if (!contact.rowCount)
        throw new BookingError("Choose a patient at your clinic.");
      const address = input.email ? contact.rows[0].email : "",
        emailMode = address ? emailModeFor(actor, address) : null;
      if (input.email && (!address || !emailMode))
        throw new BookingError(
          "Email updates need a verified patient address and an available sender.",
        );
      const reference = await reserveVisit(client, {
        workspace: actor.workspace,
        patient,
        clinic: clinic.clinic_id,
        slot: input.slot,
        profileSlug: input.service,
        expectedFeeCents: input.fee,
        expectedService: input.expectedService,
        expectedBookingPolicy: input.expectedBookingPolicy ?? "instant",
        address,
        emailMode,
      });
      await client.query(
        "INSERT INTO assisted_bookings(workspace_id,reference,clinic_id,entered_by,source,email_allowed,consent_version) VALUES($1,$2,$3,$4,$5,$6,'appointment-updates-v1')",
        [
          actor.workspace,
          reference,
          clinic.clinic_id,
          actor.account,
          input.source,
          input.email,
        ],
      );
      return reference;
    },
  );
}
const visitQuery = `SELECT a.reference,a.status,a.revision,a.request_deadline,a.decline_reason,pat.name patient,COALESCE(g.doctor_name,doc.name) doctor,COALESCE(g.service_name,v.name) visit,p.amount_cents,p.method payment_method,p.status payment,
  s.starts_at,to_char(s.starts_at AT TIME ZONE 'Africa/Harare','YYYY-MM-DD') AS "day",dp.slug,COALESCE(b.source,CASE WHEN a.booked_online THEN 'online' END) source,clerk.name clerk,b.recorded_at entered_at,
  CASE WHEN $3::text IS NOT NULL THEN pref.phone END patient_phone
  FROM reception_scope r JOIN doctors d ON (d.workspace_id,d.clinic_id)=(r.workspace_id,r.clinic_id)
  JOIN schedule_slots s ON (s.workspace_id,s.doctor_id)=(d.workspace_id,d.id) JOIN appointments a ON a.slot_id=s.id
  JOIN visit_types v ON (v.workspace_id,v.id)=(s.workspace_id,s.visit_type_id) JOIN payments p ON (p.workspace_id,p.reference)=(a.workspace_id,a.reference)
  JOIN doctor_profiles dp ON (dp.workspace_id,dp.doctor_id)=(d.workspace_id,d.id) JOIN accounts doc ON (doc.workspace_id,doc.id)=(d.workspace_id,d.id)
  JOIN accounts pat ON (pat.workspace_id,pat.id)=(a.workspace_id,a.patient_id) LEFT JOIN patient_preferences pref ON (pref.workspace_id,pref.account_id)=(pat.workspace_id,pat.id)
  LEFT JOIN assisted_bookings b ON (b.workspace_id,b.reference)=(a.workspace_id,a.reference) LEFT JOIN accounts clerk ON (clerk.workspace_id,clerk.id)=(b.workspace_id,b.entered_by)
  LEFT JOIN appointment_agreements g ON (g.workspace_id,g.reference)=(a.workspace_id,a.reference)
  WHERE r.workspace_id=$1 AND r.account_id=$2 AND ($3::text IS NULL OR a.reference=$3)
  AND ($4::date IS NULL OR (s.starts_at AT TIME ZONE 'Africa/Harare')::date=$4) AND ($5::text IS NULL OR dp.slug=$5) ORDER BY s.starts_at,pat.name`;
export async function deskVisits(
  actor: Actor,
  filter: { date?: string; reference?: string; doctor?: string },
): Promise<DeskVisit[]> {
  requireDesk(actor);
  if (!filter.reference && !validDay(filter.date ?? "")) return [];
  await db().query("SELECT medbook_expire_holds($1)", [actor.workspace]);
  const { rows } = await db().query(visitQuery, [
    actor.workspace,
    actor.account,
    filter.reference ?? null,
    filter.date ?? null,
    filter.doctor || null,
  ]);
  return rows.map((v) => ({
    ...v,
    starts_at: v.starts_at.toISOString(),
    entered_at: v.entered_at?.toISOString() ?? null,
    request_deadline: v.request_deadline?.toISOString() ?? null,
  }));
}

export async function findDeskBookingReference(
  actor: Actor,
  input: unknown,
): Promise<{ status: "invalid" | "not-found" } | { status: "found"; reference: string }> {
  requireDesk(actor);
  if (typeof input !== "string" || input.length > 32)
    return { status: "invalid" };
  const reference = input.trim().toUpperCase();
  // Current references have 12 hex characters; retain the legacy demo format.
  if (!/^MB-(?:[0-9A-F]{12}|\d{4})$/.test(reference))
    return { status: "invalid" };
  const { rows } = await db().query<{ reference: string }>(
    `SELECT a.reference
      FROM reception_scope r
      JOIN appointments a ON a.workspace_id=r.workspace_id AND a.reference=$3
      JOIN schedule_slots s ON (s.workspace_id,s.id)=(a.workspace_id,a.slot_id)
      JOIN doctors d ON (d.workspace_id,d.id,d.clinic_id)=(s.workspace_id,s.doctor_id,r.clinic_id)
      WHERE r.workspace_id=$1 AND r.account_id=$2`,
    [actor.workspace, actor.account, reference],
  );
  return rows[0]
    ? { status: "found", reference: rows[0].reference }
    : { status: "not-found" };
}

export async function deskAction(
  actor: Actor,
  ref: string,
  revision: number,
  command: DeskCommand,
  key: string,
  slot = "",
  reason = "",
) {
  requireDesk(actor);
  if (!key || !Number.isSafeInteger(revision) || revision < 1)
    throw new BookingError("Reload the appointment and try again.");
  if (command === "move" || command === "cancel") {
    if (!Object.hasOwn(reasonLabels, reason))
      throw new BookingError("Choose a reason for the change.");
    return command === "move"
      ? reschedule(actor, ref, slot, revision, key, reason)
      : cancel(actor, ref, revision, key, reason);
  }
  const next = {
    check_in: "checked_in",
    complete: "completed",
    no_show: "no_show",
  }[command];
  if (!next) throw new BookingError("Choose a valid appointment action.");
  return appointmentOperation(
    actor,
    key,
    ["attendance", command, ref, revision],
    async (client) => {
      const changed = await client.query(
        `UPDATE appointments a SET status=$5,revision=a.revision+1 FROM schedule_slots s,doctors d,reception_scope r
      WHERE a.workspace_id=$1 AND a.reference=$2 AND a.revision=$3 AND (s.workspace_id,s.id)=(a.workspace_id,a.slot_id)
      AND (s.workspace_id,s.doctor_id)=(d.workspace_id,d.id) AND (r.workspace_id,r.clinic_id)=(d.workspace_id,d.clinic_id) AND r.account_id=$4
      AND (($5='checked_in' AND a.status='confirmed' AND (s.starts_at AT TIME ZONE 'Africa/Harare')::date=(now() AT TIME ZONE 'Africa/Harare')::date)
       OR ($5='completed' AND a.status='checked_in') OR ($5='no_show' AND a.status='confirmed' AND s.starts_at<=now()))`,
        [actor.workspace, ref, revision, actor.account, next],
      );
      if (!changed.rowCount)
        throw new BookingError(
          "The visit changed or is outside the allowed time. Refresh the appointment.",
        );
      if (next === "no_show")
        await client.query(
          "UPDATE payments SET status='void' WHERE workspace_id=$1 AND reference=$2 AND method='clinic' AND status='due'",
          [actor.workspace, ref],
        );
      return ref;
    },
  );
}
