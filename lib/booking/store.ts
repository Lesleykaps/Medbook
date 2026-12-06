import { bookingPolicyKey, declineReasons } from "./types";
import type { PoolClient } from "pg";
import { randomBytes, randomUUID } from "node:crypto";
import {
  appointmentOperation,
  BookingError,
  SlotUnavailable,
} from "./operations";
import { originalChangePolicy, policyKey, type ChangePolicy } from "./change-policy";
import { tokenDigest as digest } from "./identity";
import { db, transaction, withClinicSession } from "./clinic-database";
import { db as serviceDb, transaction as serviceTransaction } from "./service-database";
import { nextOpeningJoin } from "./next-opening";
import { settleSimulatedPayments } from "../payments/simulator";
import { demoPortraits } from "./demo-portraits";
import { emailAddress, matchesPilotInbox, resendPilotInbox } from "./email.mjs";
import type {
  Actor,
  CheckoutService,
  DoctorProfile,
  EmailMode,
  TestScenario,
  Role,
  Service,
  Slot,
  Visit,
  Workspace,
} from "./types";

export { closePool } from "./database";
export { BookingError, SlotUnavailable };
export function emailModeFor(actor: Actor, address?: string): EmailMode | null {
  const mode = process.env.MEDBOOK_EMAIL_MODE;
  if (mode === "resend-test") {
    const inbox = resendPilotInbox(process.env);
    if (!inbox) return "preview";
    if (address === undefined) return "resend-test";
    return matchesPilotInbox(address, inbox) ? "resend" : "preview";
  }
  if (mode === "resend")
    return process.env.RESEND_API_KEY?.trim() &&
      process.env.MEDBOOK_EMAIL_FROM?.trim()
      ? "resend"
      : null;
  return mode === "preview" ||
    (!mode && actor.demo && process.env.MEDBOOK_LOCAL_PREVIEW === "1")
    ? "preview"
    : null;
}
export async function actorFor(token?: string): Promise<Actor | null> {
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
  const { rows } = await withClinicSession(token, () =>
    db().query<Actor>("SELECT workspace,account,role,name,demo FROM medbook_session_actor()"),
  );
  return rows[0] ?? null;
}
export async function newPreview() {
  if (process.env.MEDBOOK_LOCAL_PREVIEW !== "1")
    throw new BookingError("Local preview is disabled.");
  const token = randomBytes(32).toString("hex"),
    ws = randomUUID();
  await serviceTransaction(async (client) => {
    await client.query("INSERT INTO workspaces VALUES ($1,true)", [ws]);
    await client.query(
      `INSERT INTO accounts VALUES
      ($1,'patient','patient','Tariro Ndlovu'),
      ($1,'admin','admin','Rudo Banda')`,
      [ws],
    );
    await client.query("SELECT seed_demo_directory($1)", [ws]);
    if (
      process.env.MEDBOOK_DIRECTORY_PUBLICATIONS === "review" &&
      !process.env.VERCEL
    )
      await client.query(
        "INSERT INTO clinic_change_policies SELECT workspace_id,id,120,0 FROM clinics WHERE workspace_id=$1 ON CONFLICT DO NOTHING",
        [ws],
      );
    await client.query(
      `INSERT INTO appointments(workspace_id,reference,slot_id,patient_id,status)
      SELECT $1,'MB-2048',id,'patient','confirmed' FROM schedule_slots
      WHERE workspace_id=$1 AND doctor_id='doctor' AND (starts_at AT TIME ZONE 'Africa/Harare')::time='10:00' ORDER BY starts_at LIMIT 1`,
      [ws],
    );
    await client.query(
      "INSERT INTO payments(workspace_id,reference,amount_cents,currency,method,status) VALUES ($1,'MB-2048',3500,'USD','clinic','due')",
      [ws],
    );
    await client.query(
      "INSERT INTO sessions VALUES ($1,$2,'patient',now()+interval '14 days')",
      [digest(token), ws],
    );
  });
  return token;
}
export async function changePreviewRole(
  token: string,
  role: Role,
  reference?: string,
) {
  if (
    process.env.MEDBOOK_LOCAL_PREVIEW !== "1" ||
    !["patient", "doctor", "admin"].includes(role)
  )
    throw new BookingError("Preview unavailable.");
  // A booking handoff selects the clinician who owns the actual appointment.
  // Role changes are restricted to this browser's isolated demo workspace.
  const changed = await serviceDb().query(
    `UPDATE sessions s SET account_id = CASE WHEN $2='doctor'
      THEN COALESCE((SELECT d.doctor_id FROM appointment_detail d
        WHERE d.workspace_id=s.workspace_id AND ($3::text IS NULL OR d.reference=$3)
        ORDER BY d.created_at DESC, d.reference LIMIT 1), 'doctor') ELSE $2 END
     FROM workspaces w WHERE s.workspace_id=w.id AND w.demo AND s.token_hash=$1
     AND s.expires_at>now()
     AND ($3::text IS NULL OR EXISTS (SELECT 1 FROM appointments a WHERE a.workspace_id=w.id AND a.reference=$3))`,
    [digest(token), role, reference ?? null],
  );
  if (!changed.rowCount)
    throw new BookingError("Appointment or preview session unavailable.");
}
export async function visitsFor(
  actor: Actor,
  reference?: string,
): Promise<Visit[]> {
  if (actor.role === "receptionist") return [];
  await db().query("SELECT medbook_expire_holds($1)", [actor.workspace]);
  await settleSimulatedPayments(actor);
  const { rows } = await db().query(
    `SELECT a.reference,s.doctor_id AS offering_id,a.status,pat.name AS patient,COALESCE(g.doctor_name,doc.name) doctor,COALESCE(g.clinic_name,clinic.name) clinic,
      COALESCE(g.service_name,v.name) visit,COALESCE(g.minutes,v.minutes) minutes,p.amount_cents,p.currency,
      COALESCE(ab.source,CASE WHEN a.booked_online THEN 'online' END) AS booking_source, CASE WHEN $2 IN ('doctor','admin') THEN clerk.name END AS entered_by,
      (a.status IN ('confirmed','awaiting_payment','pending_review','checked_in') AND s.starts_at>=statement_timestamp() AND NOT medbook_credential_eligible(a.workspace_id,offering.clinic_id,s.doctor_id)) AS credential_followup,
      COALESCE(g.city,clinic.city) AS city,CASE WHEN g.reference IS NULL THEN policy.move_notice_minutes ELSE g.move_notice_minutes END AS move_notice_minutes,COALESCE(g.cancel_notice_minutes,0) AS cancel_notice_minutes,g.reference IS NOT NULL AS terms_recorded,
      CASE WHEN $2 IN ('doctor','admin') THEN pref.phone END AS contact_phone,CASE WHEN $2 IN ('doctor','admin') THEN pref.language END AS contact_language,
      p.status AS payment,s.starts_at,a.created_at,a.slot_id,a.hold_until,a.revision,a.request_deadline,a.decline_reason,a.reviewed_at,
      (a.status='pending_review' AND $2 IN ('doctor','admin') AND medbook_request_reviewer(a.workspace_id,offering.practitioner_id,$3)) AS can_review,
      p.method AS payment_method,p.mode AS payment_mode,p.current_attempt AS payment_attempt,
      COALESCE((SELECT jsonb_agg(jsonb_build_object('id',n.id,'kind',n.kind,'channel',n.channel,'status',n.status,
        'visit_at',n.visit_at,'due_at',n.due_at,'updated_at',n.updated_at) ORDER BY n.revision DESC,n.due_at,n.channel)
        FROM appointment_notifications n WHERE (n.workspace_id,n.reference)=(a.workspace_id,a.reference)), '[]') AS notices,
      COALESCE((SELECT jsonb_agg(jsonb_build_object('id',r.attempt_id,'reason',r.reason,'reviewed_at',r.reviewed_at,
        'provider_reference',CASE WHEN $2='admin' THEN t.provider_reference END) ORDER BY r.created_at)
        FROM payment_reviews r JOIN payment_attempts t ON t.id=r.attempt_id
        WHERE (r.workspace_id,r.reference)=(a.workspace_id,a.reference)), '[]') AS reviews
    FROM appointments a JOIN payments p USING(workspace_id,reference)
    JOIN schedule_slots s ON (s.workspace_id,s.id)=(a.workspace_id,a.slot_id)
    JOIN doctors offering ON (offering.workspace_id,offering.id)=(s.workspace_id,s.doctor_id)
    JOIN accounts doc ON (doc.workspace_id,doc.id)=(s.workspace_id,s.doctor_id)
    JOIN accounts pat ON (pat.workspace_id,pat.id)=(a.workspace_id,a.patient_id)
    JOIN clinics clinic ON (clinic.workspace_id,clinic.id)=(offering.workspace_id,offering.clinic_id)
    JOIN visit_types v ON (v.workspace_id,v.id)=(s.workspace_id,s.visit_type_id)
    LEFT JOIN clinic_change_policies policy ON (policy.workspace_id,policy.clinic_id)=(clinic.workspace_id,clinic.id)
    LEFT JOIN assisted_bookings ab ON (ab.workspace_id,ab.reference)=(a.workspace_id,a.reference)
    LEFT JOIN accounts clerk ON (clerk.workspace_id,clerk.id)=(ab.workspace_id,ab.entered_by)
    LEFT JOIN appointment_agreements g ON (g.workspace_id,g.reference)=(a.workspace_id,a.reference)
    LEFT JOIN patient_preferences pref ON (pref.workspace_id,pref.account_id)=(a.workspace_id,a.patient_id) WHERE EXISTS(SELECT FROM accounts a WHERE a.workspace_id=$1 AND a.id=$3 AND a.role=$2 AND a.disabled_at IS NULL) AND a.workspace_id=$1 AND ($4::text IS NULL OR a.reference=$4) AND
    ($2='admin' OR ($2='patient' AND a.patient_id=$3) OR ($2='doctor' AND EXISTS(SELECT FROM doctors scope WHERE (scope.workspace_id,scope.id,scope.practitioner_id)=(a.workspace_id,s.doctor_id,$3))))
    ORDER BY s.starts_at,a.created_at`,
    [actor.workspace, actor.role, actor.account, reference ?? null],
  );
  return rows.map((row) => ({
    ...row,
    patient_moves_enabled:
      process.env.MEDBOOK_DISABLE_PATIENT_RESCHEDULE !== "1",
    hold_until: row.hold_until?.toISOString() ?? null,
    request_deadline: row.request_deadline?.toISOString() ?? null,
    reviewed_at: row.reviewed_at?.toISOString() ?? null,
    starts_at: row.starts_at.toISOString(),
    created_at: row.created_at.toISOString(),
  }));
}
export async function repeatOffering(actor:Actor, reference:string) {
  if (actor.role!=="patient") return null;
  const {rows}=await db().query<{slug:string}>(`SELECT p.slug FROM appointments a JOIN schedule_slots s ON s.id=a.slot_id
    JOIN doctor_profiles p ON (p.workspace_id,p.doctor_id,p.visit_type_id)=(s.workspace_id,s.doctor_id,s.visit_type_id)
    JOIN doctors d ON (d.workspace_id,d.id)=(p.workspace_id,p.doctor_id)
    WHERE a.workspace_id=$1 AND a.reference=$2 AND a.patient_id=$3 AND a.status='completed'
    AND medbook_patient_can_discover(a.workspace_id,$3,d.id) AND medbook_credential_eligible(a.workspace_id,d.clinic_id,d.id)`,[actor.workspace,reference,actor.account]);
  return rows[0]?.slug??null;
}
const offeringFields = `p.slug,p.doctor_id,p.visit_type_id,ac.name AS doctor,c.name AS clinic,c.city,
  v.name AS visit,v.minutes,v.fee_cents,v.currency,COALESCE(k.booking_mode,'instant') AS booking_mode,c.request_hours`;
const offeringTables = `
  FROM doctor_profiles p
  JOIN doctors d ON (d.workspace_id,d.id)=(p.workspace_id,p.doctor_id)
  JOIN accounts ac ON (ac.workspace_id,ac.id)=(d.workspace_id,d.id)
  JOIN clinics c ON (c.workspace_id,c.id)=(d.workspace_id,d.clinic_id)
  JOIN visit_types v ON (v.workspace_id,v.id)=(p.workspace_id,p.visit_type_id)
  LEFT JOIN doctor_calendars k ON (k.workspace_id,k.doctor_id)=(p.workspace_id,p.doctor_id)`;

export async function checkoutOfferingFor(actor: Actor, slug: string, source = db()) {
  if (actor.role !== "patient") throw new BookingError("Patient access required.");
  const { rows: [row] } = await source.query<
    CheckoutService & Pick<DoctorProfile, "doctor_id" | "visit_type_id"> & {
      move_notice_minutes: number | null;
      cancel_notice_minutes: number | null;
    }
  >(
    `SELECT ${offeringFields},policy.move_notice_minutes,policy.cancel_notice_minutes
     ${offeringTables}
     LEFT JOIN clinic_change_policies policy ON (policy.workspace_id,policy.clinic_id)=(c.workspace_id,c.id)
     WHERE p.workspace_id=$1 AND p.slug=$2 AND medbook_credential_eligible(p.workspace_id,c.id,p.doctor_id)
       AND medbook_patient_can_discover(p.workspace_id,$3,p.doctor_id)`,
    [actor.workspace, slug, actor.account],
  );
  if (!row) return null;
  const { doctor_id, visit_type_id, move_notice_minutes, cancel_notice_minutes, ...service } = row;
  const policy: ChangePolicy = cancel_notice_minutes === null
    ? originalChangePolicy
    : { move_notice_minutes, cancel_notice_minutes };
  return { doctorId: doctor_id, serviceId: visit_type_id, service, policy };
}

export async function directoryFor(
  actor: Actor,
  slug?: string,
): Promise<DoctorProfile[]> {
  if (actor.role === "receptionist")
    throw new BookingError("Open the assigned reception diary.");
  await db().query("SELECT medbook_roll_calendars($1)", [actor.workspace]);
  const { rows } = await db().query(
    `
    SELECT ${offeringFields},p.discipline,p.biography,p.languages,p.qualifications,p.portrait,
      d.speciality,c.id AS clinic_key,available.next_open,regexp_split_to_array(aid.answer,'[[:space:]]*,[[:space:]]*') medical_aid,aid.confirmed aid_confirmed
    ${offeringTables}
    LEFT JOIN clinic_directory_information aid ON (aid.workspace_id,aid.clinic_id,aid.topic)=(c.workspace_id,c.id,'medical_aid')
    ${nextOpeningJoin}
    WHERE p.workspace_id=$1 AND ($2::text IS NULL OR p.slug=$2)
      AND ($3<>'patient' OR (medbook_credential_eligible(p.workspace_id,c.id,p.doctor_id) AND medbook_patient_can_discover(p.workspace_id,$4,p.doctor_id)))
    ORDER BY (p.doctor_id='doctor') DESC,p.doctor_id`,
    [actor.workspace, slug ?? null, actor.role, actor.account],
  );
  return rows.map((row) => ({
    ...row,
    portrait:
      row.portrait ??
      (actor.demo && Object.hasOwn(demoPortraits, row.slug)
        ? demoPortraits[row.slug]
        : null),
    next_open: row.next_open?.toISOString() ?? null,
  }));
}

// Patient profiles only need the recurring hours. Diary entries and exceptions stay in the clinic workspace.
export async function profileHours(actor: Actor, doctorId: string) {
  if (actor.role === "receptionist")
    throw new BookingError("Open the assigned reception diary.");
  const { rows } = await db().query<{
    weekday: number;
    start: number;
    end: number;
  }>(
    `SELECT weekday, start_minute AS start, end_minute AS "end"
       FROM weekly_hours WHERE workspace_id=$1 AND doctor_id=$2 ORDER BY weekday,start_minute`,
    [actor.workspace, doctorId],
  );
  return rows;
}

export function slotsFor(
  actor: Actor,
  doctorId: string,
  serviceId?: string,
): Promise<Slot[]> {
  return transaction((client) =>
    readVisitSlots(client, actor, doctorId, serviceId),
  );
}

export async function readVisitSlots(
  client: PoolClient,
  actor: Actor,
  doctorId: string,
  serviceId?: string,
): Promise<Slot[]> {
  if (actor.role === "receptionist")
    throw new BookingError("Schedule unavailable.");
  if (actor.role === "doctor") {
    const clinician = await client.query(
      "SELECT 1 FROM doctors WHERE workspace_id=$1 AND id=$2 AND practitioner_id=$3",
      [actor.workspace, doctorId, actor.account],
    );
    if (!clinician.rowCount) throw new BookingError("Schedule unavailable.");
  }
  await client.query("SELECT medbook_roll_calendars($1,$2)", [
    actor.workspace,
    doctorId,
  ]);
  const diaryControls =
    actor.role === "patient" ? "" : ", o.eligible AND o.free AS toggleable";
  const { rows } = await client.query(
    `SELECT o.id,o.visit_type_id,o.starts_at, CASE WHEN a.slot_id IS NOT NULL THEN 'booked'
    WHEN NOT o.free OR NOT o.offered THEN 'blocked' ELSE 'open' END state${diaryControls}
    FROM practice_slot_options o LEFT JOIN reserved_slots a ON (a.workspace_id,a.slot_id)=(o.workspace_id,o.id)
    WHERE o.workspace_id=$1 AND o.doctor_id=$2 AND ($3::text IS NULL OR o.visit_type_id=$3)
    AND ($4<>'patient' OR (SELECT medbook_patient_can_discover($1,$5,$2)))
    AND (o.published OR ($4='doctor' AND a.slot_id IS NOT NULL))
    AND o.starts_at>now() ORDER BY o.starts_at`,
    [actor.workspace, doctorId, serviceId ?? null, actor.role, actor.account],
  );
  return rows.map((s) => ({ ...s, starts_at: s.starts_at.toISOString() }));
}
export async function workspaceFor(
  actor: Actor,
  reference?: string,
): Promise<Workspace> {
  if (actor.role === "receptionist")
    throw new BookingError("Open the assigned reception diary.");
  const focused =
    actor.role === "doctor" && reference
      ? await db().query(
          "SELECT s.doctor_id FROM appointments ap JOIN schedule_slots s ON s.id=ap.slot_id JOIN doctors d ON (d.workspace_id,d.id)=(s.workspace_id,s.doctor_id) WHERE ap.workspace_id=$1 AND ap.reference=$2 AND d.practitioner_id=$3",
          [actor.workspace, reference, actor.account],
        )
      : null;
  const doctorId =
    actor.role === "doctor"
      ? (focused?.rows[0]?.doctor_id ?? actor.account)
      : "doctor";
  const [visits, slots, services] = await Promise.all([
    visitsFor(actor),
    slotsFor(actor, doctorId),
    db().query<Service>(
      `SELECT ac.name doctor,d.speciality,c.name clinic,c.city,v.name visit,v.minutes,v.fee_cents,v.currency
    FROM visit_types v JOIN doctors d ON (d.workspace_id,d.id)=(v.workspace_id,v.doctor_id)
    JOIN accounts ac ON (ac.workspace_id,ac.id)=(d.workspace_id,d.id)
    JOIN clinics c ON (c.workspace_id,c.id)=(d.workspace_id,d.clinic_id)
    WHERE v.workspace_id=$1 AND d.id=$2 ORDER BY v.id LIMIT 1`,
      [actor.workspace, doctorId],
    ),
  ]);
  if (!services.rows[0])
    throw new BookingError("No service is configured for this doctor.");
  return {
    actor,
    pending_requests: visits.filter(v => v.can_review).sort((a,b) => (a.request_deadline ?? "").localeCompare(b.request_deadline ?? "")).map(({ reference,patient,starts_at,request_deadline })=>({ reference,patient,starts_at,request_deadline })),
    visits:
      actor.role === "doctor"
        ? visits.filter((v) => v.offering_id === doctorId)
        : visits,
    slots,
    service: services.rows[0],
  };
}
type WalletReservation = {
  id: string;
  method: "ecocash" | "onemoney";
  mode: "paynow-test" | "simulator";
  scenario: TestScenario;
};

/** Writes a validated appointment, payment and notifications in the caller's transaction. */
export async function reserveVisit(
  client: PoolClient,
  {
    workspace,
    patient,
    clinic,
    slot,
    profileSlug,
    wallet,
    address,
    emailMode,
    expectedFeeCents,
    expectedBookingPolicy,
    bookedOnline = false,
    enforcePilot = false,
    expectedPolicy,
    expectedService,
  }: {
    workspace: string;
    patient: string;
    clinic?: string;
    slot: string;
    profileSlug: string;
    wallet?: WalletReservation;
    address: string;
    emailMode: EmailMode | null;
    expectedFeeCents?: number;
    expectedPolicy?: string;
    bookedOnline?: boolean;
    enforcePilot?: boolean;
    expectedBookingPolicy?: string;
    expectedService?: { name: string; minutes: number };
  },
) {
  await client.query(
    "SELECT k.revision FROM doctor_calendars k JOIN schedule_slots s ON (s.workspace_id,s.doctor_id)=(k.workspace_id,k.doctor_id) WHERE s.workspace_id=$1 AND s.id=$2 FOR SHARE OF k",
    [workspace, slot],
  );
  const { rows } = await client.query(
    `SELECT v.name,v.minutes,v.fee_cents,v.currency,s.starts_at,d.clinic_id,d.id AS doctor_id,v.id AS service_id,COALESCE(k.booking_mode,'instant') booking_mode,c.request_hours FROM schedule_slots s JOIN doctors d ON (d.workspace_id,d.id)=(s.workspace_id,s.doctor_id) JOIN visit_types v
  ON (v.workspace_id,v.id)=(s.workspace_id,s.visit_type_id)
  JOIN doctor_profiles p ON (p.workspace_id,p.visit_type_id)=(s.workspace_id,s.visit_type_id)
  JOIN clinics c ON (c.workspace_id,c.id)=(d.workspace_id,d.clinic_id)
  LEFT JOIN doctor_calendars k ON (k.workspace_id,k.doctor_id)=(s.workspace_id,s.doctor_id)
  WHERE s.workspace_id=$1 AND s.id=$2 AND p.slug=$3 AND ($4::text IS NULL OR d.clinic_id=$4)
    AND ($4::text IS NOT NULL OR medbook_patient_can_discover(s.workspace_id,$5,s.doctor_id))
    AND s.published AND NOT s.blocked AND EXISTS(SELECT FROM practice_slot_options o WHERE o.id=s.id AND o.offered AND o.free) FOR UPDATE OF s FOR SHARE OF v,c`,
    [workspace, slot, profileSlug, clinic ?? null, patient],
  );
  if (!rows.length)
    throw new SlotUnavailable(
      "This time is unavailable or already booked. Please choose another.",
    );
  if (enforcePilot) {
    const { rows: [current] } = await client.query<{ allowed: boolean }>(
      "SELECT medbook_pilot_patient_can_book($1,$2,$3,$4,$5,$6) AS allowed",
      [workspace, patient, rows[0].clinic_id, rows[0].doctor_id, rows[0].service_id, !process.env.VERCEL],
    );
    if (!current.allowed)
      throw new BookingError("Online booking isn’t open yet. Contact the clinic for appointments.");
  }
  if (
    expectedService &&
    (expectedService.name !== rows[0].name ||
      expectedService.minutes !== rows[0].minutes)
  )
    throw new BookingError(
      "The consultation or its duration changed. Review the service before confirming.",
    );
  if (expectedFeeCents !== undefined && rows[0].fee_cents !== expectedFeeCents)
    throw new BookingError(
      "The consultation fee changed. Review the updated fee before confirming.",
    );
  const requested = rows[0].booking_mode === "request";
  if (expectedBookingPolicy !== undefined && expectedBookingPolicy !== bookingPolicyKey(rows[0]))
    throw new BookingError("The booking policy changed. Review the appointment again.");
  if (requested && wallet)
    throw new BookingError("This service requires practitioner approval. Choose pay at clinic.");
  if (wallet && (rows[0].fee_cents <= 0 || rows[0].currency !== "USD"))
    throw new BookingError(
      "This consultation cannot be paid using a test wallet.",
    );
  const ref =
    "MB-" + randomUUID().replaceAll("-", "").slice(0, 12).toUpperCase();
  await client.query("SELECT medbook_expire_holds($1)", [workspace]);
  const added = await client.query(
    `INSERT INTO appointments(workspace_id,reference,slot_id,patient_id,status,hold_until,notification_email,email_mode,request_deadline,request_window_hours,booked_online)
  SELECT $1,$2,$3,$4,CASE WHEN $9 THEN 'pending_review' WHEN $5 THEN 'awaiting_payment' ELSE 'confirmed' END,
    CASE WHEN $9 THEN deadline WHEN $5 THEN least(clock_timestamp()+interval '10 minutes',$6::timestamptz) END,$7,$8,
    CASE WHEN $9 THEN deadline END,CASE WHEN $9 THEN $10::integer END,$11
  FROM (SELECT least(statement_timestamp()+make_interval(hours=>$10::integer),$6::timestamptz) AS deadline) terms
  WHERE $6::timestamptz > clock_timestamp()
  ON CONFLICT DO NOTHING`,
    [
      workspace,
      ref,
      slot,
      patient,
      Boolean(wallet),
      rows[0].starts_at,
      address || null,
      emailMode,
      requested,
      rows[0].request_hours,
      bookedOnline,
    ],
  );
  if (!added.rowCount)
    throw new SlotUnavailable(
      "Someone has already booked this time. Please choose another.",
    );
  if (expectedPolicy !== undefined) {
    const agreement = await client.query(
      "SELECT move_notice_minutes,cancel_notice_minutes FROM appointment_agreements WHERE workspace_id=$1 AND reference=$2",
      [workspace, ref],
    );
    if (!agreement.rowCount || policyKey(agreement.rows[0]) !== expectedPolicy)
      throw new BookingError(
        "This clinic’s change rules were updated. Review the details again.",
      );
  }
  await client.query(
    `INSERT INTO payments(workspace_id,reference,amount_cents,currency,method,status,mode,current_attempt)
   VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [
      workspace,
      ref,
      rows[0].fee_cents,
      rows[0].currency,
      wallet?.method ?? "clinic",
      wallet ? "pending" : requested ? "not_due" : "due",
      wallet?.mode ?? "clinic",
      wallet?.id ?? null,
    ],
  );
  if (wallet) {
    await client.query(
      "INSERT INTO payment_attempts(id,workspace_id,reference,scenario) VALUES ($1,$2,$3,$4)",
      [wallet.id, workspace, ref, wallet.scenario],
    );
  }
  return ref;
}

export async function book(
  actor: Actor,
  slot: string,
  profileSlug: string,
  wallet?: WalletReservation,
  email?: string,
  expectedFeeCents?: number,
  operationKey?: string,
  expectedPolicy?: string,
  expectedService?: { name: string; minutes: number },
  expectedBookingPolicy?: string,
) {
  if (actor.role !== "patient" || !/^\d{1,18}$/.test(slot))
    throw new BookingError("Choose an available appointment.");
  const address = typeof email === "string" ? email.trim() : "";
  const emailMode = address ? emailModeFor(actor, address) : null;
  if (
    email !== undefined &&
    (typeof email !== "string" ||
      !emailMode ||
      !emailAddress.safeParse(address).success)
  )
    throw new BookingError(
      "Enter a valid email address or turn off email updates.",
    );
  return appointmentOperation(
    actor,
    operationKey,
    [
      "book",
      slot,
      profileSlug,
      wallet?.method ?? "clinic",
      wallet?.mode,
      wallet?.scenario,
      address.toLowerCase(),
      expectedFeeCents,
      expectedPolicy,
      ...(expectedBookingPolicy === undefined ? [] : [expectedBookingPolicy]),
      ...(expectedService
        ? [expectedService.name, expectedService.minutes]
        : []),
    ],
    async (client) => {
      if (!actor.demo && process.env.MEDBOOK_PUBLIC_BOOKING !== "1") {
        const { rows: [membership] } = await serviceDb().query<{ review_fixture: boolean }>(
          "SELECT review_fixture FROM patient_clinic_memberships WHERE workspace_id=$1 AND account_id=$2",
          [actor.workspace, actor.account],
        );
        if (membership && (!membership.review_fixture || process.env.VERCEL))
          throw new BookingError("Online booking isn’t open yet. Contact the clinic for appointments.");
      }
      if (
        !actor.demo &&
        process.env.MEDBOOK_PATIENT_VERIFICATION === "required"
      ) {
        const verified = await client.query<{ email: string }>(
          `SELECT p.email FROM clinic_patient_contacts p JOIN accounts a ON (a.workspace_id,a.id)=(p.workspace_id,p.account_id)
           WHERE p.workspace_id=$1 AND p.account_id=$2 AND p.email_verified_at IS NOT NULL FOR SHARE OF a`,
          [actor.workspace, actor.account],
        );
        const guest = await serviceDb().query(
          `SELECT l.password_hash IS NULL AND l.email LIKE '%@guest.medbook.invalid' AS isolated_guest FROM patient_login_scope s
           JOIN pilot_logins l ON (l.workspace_id,l.account_id)=(s.login_workspace,s.login_account)
           WHERE s.workspace_id=$1 AND s.account_id=$2 LIMIT 1`,
          [actor.workspace, actor.account],
        );
        if (!verified.rowCount && !guest.rows[0]?.isolated_guest)
          throw new BookingError("Verify your clinic email before booking.");
        if (address && verified.rows[0] && address.toLowerCase() !== verified.rows[0].email)
          throw new BookingError(
            "Use your verified account email for updates.",
          );
      }
      return reserveVisit(client, {
        workspace: actor.workspace,
        patient: actor.account,
        slot,
        profileSlug,
        wallet,
        address,
        emailMode,
        expectedFeeCents,
        expectedPolicy,
        expectedService,
        expectedBookingPolicy,
        bookedOnline: true,
        enforcePilot: !actor.demo,
      });
    },
  );
}
export async function decideRequest(
  actor: Actor,
  reference: string,
  revision: number,
  decision: "approve" | "decline",
  reason: string | null,
  key: string,
) {
  if (
    !["doctor", "admin"].includes(actor.role) ||
    !Number.isSafeInteger(revision) ||
    !["approve", "decline"].includes(decision) ||
    !key ||
    (decision === "decline"
      ? !reason || !Object.hasOwn(declineReasons, reason)
      : reason !== null)
  )
    throw new BookingError(
      "Choose an authorized request decision and a reason when declining.",
    );
  return appointmentOperation(
    actor,
    key,
    ["request_decision", reference, revision, decision, reason],
    async (client) => {
      const changed = await client.query(
        `UPDATE appointments ap SET status=$5,decline_reason=$6,revision=ap.revision+1
       FROM schedule_slots s JOIN doctors d ON (d.workspace_id,d.id)=(s.workspace_id,s.doctor_id)
       WHERE ap.workspace_id=$1 AND ap.reference=$2 AND ap.revision=$3 AND ap.status='pending_review'
       AND (s.workspace_id,s.id)=(ap.workspace_id,ap.slot_id) AND medbook_request_reviewer($1,d.practitioner_id,$4)
       AND ap.request_deadline>clock_timestamp() RETURNING d.clinic_id`,
        [
          actor.workspace,
          reference,
          revision,
          actor.account,
          decision === "approve" ? "confirmed" : "declined",
          reason,
        ],
      );
      if (!changed.rowCount)
        throw new BookingError(
          "This request is unavailable for review. Refresh to see its current status.",
        );
      await client.query(
        "INSERT INTO practice_audit(workspace_id,actor_id,event,target,clinic_id,reason) VALUES($1,$2,$3,$4,$5,$6)",
        [
          actor.workspace,
          actor.account,
          decision === "approve" ? "request_approved" : "request_declined",
          reference,
          changed.rows[0].clinic_id,
          reason ?? "practitioner_approval",
        ],
      );
      return reference;
    },
  );
}
export async function setBlocked(actor: Actor, slot: string, blocked: boolean) {
  if (actor.role !== "doctor" || !/^\d{1,18}$/.test(slot))
    throw new BookingError("Doctor access required.");
  await transaction(async (client) => {
    const result = await client.query(
      "SELECT id FROM schedule_slots WHERE workspace_id=$1 AND EXISTS(SELECT FROM doctors d WHERE (d.workspace_id,d.id,d.practitioner_id)=(schedule_slots.workspace_id,schedule_slots.doctor_id,$2)) AND id=$3 AND published AND starts_at>now() FOR UPDATE",
      [actor.workspace, actor.account, slot],
    );
    if (!result.rowCount) throw new BookingError("Slot unavailable.");
    const occupied = await client.query(
      "SELECT 1 FROM reserved_slots WHERE slot_id=$1",
      [slot],
    );
    if (occupied.rowCount)
      throw new BookingError("A patient has already booked this time.");
    const eligible = await client.query(
      "SELECT FROM practice_slot_options o JOIN accounts a ON a.workspace_id=o.workspace_id AND a.id=$2 WHERE o.id=$1 AND o.eligible AND o.free AND a.disabled_at IS NULL FOR SHARE OF a",
      [slot, actor.account],
    );
    if (!eligible.rowCount)
      throw new BookingError("This time is unavailable for this practitioner.");
    await client.query("UPDATE schedule_slots SET blocked=$1 WHERE id=$2", [
      blocked,
      slot,
    ]);
  });
}
export const receptionReasons = [
  "patient_request",
  "clinic_schedule",
  "entry_correction",
] as const;
async function recordDeskReason(
  client: PoolClient,
  actor: Actor,
  reference: string,
  revision: number,
  reason?: string,
) {
  if (actor.role !== "receptionist") return;
  if (!receptionReasons.some((value) => value === reason))
    throw new BookingError("Choose a reason for the change.");
  await client.query(
    "INSERT INTO reception_change_reasons VALUES ($1,$2,$3,$4)",
    [actor.workspace, reference, revision, reason],
  );
}
export async function cancel(
  actor: Actor,
  reference: string,
  revision?: number,
  operationKey?: string,
  reason?: string,
) {
  if (!["patient", "receptionist"].includes(actor.role))
    throw new BookingError("Appointment access required.");
  return appointmentOperation(
    actor,
    operationKey,
    [
      "cancel",
      reference,
      revision,
      ...(actor.role === "receptionist" ? [reason] : []),
    ],
    async (client) => {
      const changed = await client.query(
        `UPDATE appointments a SET status='cancelled',revision=a.revision+1
      FROM schedule_slots s,patient_visit_rules rules
      WHERE a.workspace_id=$1 AND a.reference=$3 AND ($4::integer IS NULL OR a.revision=$4)
      AND (($5='patient' AND a.patient_id=$2) OR ($5='receptionist' AND a.status='confirmed' AND EXISTS (
        SELECT 1 FROM reception_scope r JOIN doctors d ON (d.workspace_id,d.clinic_id)=(r.workspace_id,r.clinic_id)
        WHERE r.workspace_id=a.workspace_id AND r.account_id=$2 AND d.id=s.doctor_id)))
      AND (rules.workspace_id,rules.reference)=(a.workspace_id,a.reference) AND s.id=a.slot_id
      AND (a.status='confirmed' OR (a.status IN ('awaiting_payment','pending_review') AND a.hold_until>clock_timestamp()))
      AND s.starts_at>clock_timestamp() AND ($5='receptionist' OR a.status='pending_review' OR s.starts_at>=clock_timestamp()+make_interval(mins=>rules.cancel_notice_minutes)) RETURNING a.revision`,
        [
          actor.workspace,
          actor.account,
          reference,
          revision ?? null,
          actor.role,
        ],
      );
      if (!changed.rowCount)
        throw new BookingError(
          "This appointment cannot be cancelled. Check the current time and clinic rules.",
        );
      await recordDeskReason(
        client,
        actor,
        reference,
        changed.rows[0].revision,
        reason,
      );
      await client.query(
        "UPDATE payments SET status='void' WHERE workspace_id=$1 AND reference=$2 AND method='clinic' AND status='due'",
        [actor.workspace, reference],
      );
      return reference;
    },
  );
}

export async function reschedule(
  actor: Actor,
  reference: string,
  targetSlot: string,
  revision: number,
  operationKey?: string,
  reason?: string,
) {
  if (
    !["doctor", "patient", "receptionist"].includes(actor.role) ||
    !/^\d{1,18}$/.test(targetSlot) ||
    !Number.isSafeInteger(revision)
  )
    throw new BookingError("Choose an available time for this visit.");
  try {
    return await appointmentOperation(
      actor,
      operationKey,
      [
        "move",
        reference,
        targetSlot,
        revision,
        ...(actor.role === "receptionist" ? [reason] : []),
      ],
      async (client) => {
        // Take the appointment lock first. A retried move must read its current slot after a concurrent move commits.
        const lock = await client.query(
          `SELECT a.reference FROM appointments a WHERE a.workspace_id=$1 AND a.reference=$2
            AND (($3='patient' AND a.patient_id=$4) OR EXISTS (
              SELECT 1 FROM schedule_slots s JOIN doctors d ON (d.workspace_id,d.id)=(s.workspace_id,s.doctor_id)
              WHERE s.id=a.slot_id AND (($3='doctor' AND d.practitioner_id=$4) OR ($3='receptionist' AND EXISTS (
                SELECT 1 FROM reception_scope r WHERE (r.workspace_id,r.clinic_id)=(d.workspace_id,d.clinic_id) AND r.account_id=$4))))
            ) FOR UPDATE OF a`,
          [actor.workspace, reference, actor.role, actor.account],
        );
        if (!lock.rowCount)
          throw new BookingError(
            "Only a confirmed upcoming visit on your schedule can be moved.",
          );
        const { rows } = await client.query(
          `SELECT a.slot_id,a.revision,s.doctor_id,s.visit_type_id,rules.move_notice_minutes,
            s.starts_at>=clock_timestamp()+make_interval(mins=>rules.move_notice_minutes) AS within_window
            FROM appointments a JOIN schedule_slots s ON s.id=a.slot_id
            JOIN patient_visit_rules rules ON (rules.workspace_id,rules.reference)=(a.workspace_id,a.reference)
            WHERE a.workspace_id=$1 AND a.reference=$2 AND a.status='confirmed' AND s.starts_at>clock_timestamp()`,
          [actor.workspace, reference],
        );
        const v = rows[0];
        if (!v)
          throw new BookingError(
            "Only a confirmed upcoming visit on your schedule can be moved.",
          );
        if (
          v.slot_id === targetSlot &&
          (v.revision === revision || v.revision === revision + 1)
        )
          return reference;
        if (v.revision !== revision)
          throw new BookingError(
            "This visit has changed. Check its current time.",
          );
        if (
          actor.role === "patient" &&
          (process.env.MEDBOOK_DISABLE_PATIENT_RESCHEDULE === "1" ||
            !v.within_window)
        )
          throw new BookingError(
            "Contact the clinic to move this appointment.",
          );
        await client.query(
          "SELECT revision FROM doctor_calendars WHERE workspace_id=$1 AND doctor_id=$2 FOR SHARE",
          [actor.workspace, v.doctor_id],
        );
        const destination = await client.query(
          `SELECT id FROM schedule_slots WHERE workspace_id=$1 AND doctor_id=$2 AND visit_type_id=$3
      AND id=$4 AND EXISTS(SELECT FROM practice_slot_options o WHERE o.id=schedule_slots.id AND o.offered)
      AND medbook_move_option($1,$6,id) AND starts_at>clock_timestamp()
      AND starts_at>=clock_timestamp()+make_interval(mins=>$5::integer) FOR UPDATE`,
          [
            actor.workspace,
            v.doctor_id,
            v.visit_type_id,
            targetSlot,
            actor.role === "patient" ? v.move_notice_minutes : 0,
            reference,
          ],
        );
        if (!destination.rowCount)
          throw new SlotUnavailable(
            "That time is unavailable or already reserved for another visit.",
          );
        await client.query("SELECT medbook_expire_holds($1)", [
          actor.workspace,
        ]);
        await client.query(
          "UPDATE appointments SET slot_id=$3,revision=revision+1 WHERE workspace_id=$1 AND reference=$2",
          [actor.workspace, reference, targetSlot],
        );
        await recordDeskReason(client, actor, reference, revision + 1, reason);
        return reference;
      },
    );
  } catch (error) {
    if ((error as { code?: string }).code === "23505")
      throw new SlotUnavailable(
        "That time is already reserved. Your original appointment is still booked.",
      );
    throw error;
  }
}

export async function reviewPayment(
  actor: Actor,
  reference: string,
  attempt: string,
) {
  if (actor.role !== "admin")
    throw new BookingError("Administrator access required.");
  const changed = await db().query(
    `UPDATE payment_reviews SET reviewed_at=COALESCE(reviewed_at,now()),reviewed_by=COALESCE(reviewed_by,$3)
     WHERE workspace_id=$1 AND reference=$2 AND attempt_id::text=$4 AND EXISTS(SELECT FROM accounts a WHERE a.workspace_id=$1 AND a.id=$3 AND a.role='admin' AND a.disabled_at IS NULL)`,
    [actor.workspace, reference, actor.account, attempt],
  );
  if (!changed.rowCount) throw new BookingError("Payment review unavailable.");
}
/** The shell shows a single clinic only when it matches the staff member's actual scope. */
export async function staffClinicName(actor: Actor): Promise<string | null> {
  if (actor.role === "patient") return null;
  const { rows } = await db().query<{ name: string }>(
    `SELECT c.name FROM clinics c
     WHERE c.workspace_id = $1 AND ($2 = 'admin' OR EXISTS (
       SELECT 1 FROM doctors d WHERE d.workspace_id = c.workspace_id AND d.clinic_id = c.id AND d.practitioner_id = $3
     )) ORDER BY c.id LIMIT 2`,
    [actor.workspace, actor.role, actor.account],
  );
  return rows.length === 1 ? rows[0].name : null;
}
