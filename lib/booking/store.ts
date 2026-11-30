import { randomBytes, randomUUID } from "node:crypto";
import { tokenDigest as digest } from "./identity";
import { db, transaction } from "./database";
import { settleSimulatedPayments } from "../payments/simulator";
import { demoPortraits } from "./demo-portraits";
import { emailAddress, matchesPilotInbox, resendPilotInbox } from "./email.mjs";
import type {
  Actor,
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
export class BookingError extends Error {}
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
  const { rows } = await db().query<Actor>(
    `SELECT w.id AS workspace, a.id AS account, a.role, a.name, w.demo
     FROM sessions s JOIN workspaces w ON w.id=s.workspace_id
     JOIN accounts a ON (a.workspace_id,a.id)=(s.workspace_id,s.account_id)
     WHERE s.token_hash=$1 AND s.expires_at>now()`,
    [digest(token)],
  );
  return rows[0] ?? null;
}
export async function newPreview() {
  if (process.env.MEDBOOK_LOCAL_PREVIEW !== "1")
    throw new BookingError("Local preview is disabled.");
  const token = randomBytes(32).toString("hex"),
    ws = randomUUID();
  await transaction(async (client) => {
    await client.query("INSERT INTO workspaces VALUES ($1,true)", [ws]);
    await client.query(
      `INSERT INTO accounts VALUES
      ($1,'patient','patient','Tariro Ndlovu'),
      ($1,'admin','admin','Rudo Banda')`,
      [ws],
    );
    await client.query("SELECT seed_demo_directory($1)", [ws]);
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
  const changed = await db().query(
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
export async function visitsFor(actor: Actor): Promise<Visit[]> {
  await db().query("SELECT medbook_expire_holds($1)", [actor.workspace]);
  await settleSimulatedPayments(actor);
  const { rows } = await db().query(
    `SELECT d.reference,d.status,d.patient,d.doctor,d.clinic,d.visit,d.minutes,d.amount_cents,d.currency,
      d.payment,d.starts_at,d.created_at,d.slot_id,a.hold_until,a.revision,
      p.method AS payment_method,p.mode AS payment_mode,p.current_attempt AS payment_attempt,
      COALESCE((SELECT jsonb_agg(jsonb_build_object('id',n.id,'kind',n.kind,'channel',n.channel,'status',n.status,
        'visit_at',n.visit_at,'due_at',n.due_at,'updated_at',n.updated_at) ORDER BY n.revision DESC,n.due_at,n.channel)
        FROM appointment_notifications n WHERE (n.workspace_id,n.reference)=(d.workspace_id,d.reference)), '[]') AS notices,
      COALESCE((SELECT jsonb_agg(jsonb_build_object('id',r.attempt_id,'reason',r.reason,'reviewed_at',r.reviewed_at,
        'provider_reference',CASE WHEN $2='admin' THEN t.provider_reference END) ORDER BY r.created_at)
        FROM payment_reviews r JOIN payment_attempts t ON t.id=r.attempt_id
        WHERE (r.workspace_id,r.reference)=(d.workspace_id,d.reference)), '[]') AS reviews
    FROM appointment_detail d JOIN payments p USING(workspace_id,reference)
    JOIN appointments a USING(workspace_id,reference) WHERE d.workspace_id=$1 AND
    ($2='admin' OR ($2='patient' AND d.patient_id=$3) OR ($2='doctor' AND d.doctor_id=$3))
    ORDER BY d.starts_at,d.created_at`,
    [actor.workspace, actor.role, actor.account],
  );
  return rows.map((row) => ({
    ...row,
    hold_until: row.hold_until?.toISOString() ?? null,
    starts_at: row.starts_at.toISOString(),
    created_at: row.created_at.toISOString(),
  }));
}
export async function directoryFor(
  actor: Actor,
  slug?: string,
): Promise<DoctorProfile[]> {
  await db().query("SELECT medbook_roll_calendars($1)", [actor.workspace]);
  const { rows } = await db().query(
    `
    SELECT p.slug,p.doctor_id,p.visit_type_id,p.discipline,p.biography,p.languages,
      p.qualifications,p.portrait,ac.name AS doctor,d.speciality,c.name AS clinic,c.city,
      v.name AS visit,v.minutes,v.fee_cents,v.currency,available.next_open
    FROM doctor_profiles p
    JOIN doctors d ON (d.workspace_id,d.id)=(p.workspace_id,p.doctor_id)
    JOIN accounts ac ON (ac.workspace_id,ac.id)=(d.workspace_id,d.id)
    JOIN clinics c ON (c.workspace_id,c.id)=(d.workspace_id,d.clinic_id)
    JOIN visit_types v ON (v.workspace_id,v.id)=(p.workspace_id,p.visit_type_id)
    LEFT JOIN LATERAL (SELECT min(s.starts_at) AS next_open FROM schedule_slots s
      WHERE s.workspace_id=p.workspace_id AND s.visit_type_id=p.visit_type_id
      AND s.published AND NOT s.blocked AND s.starts_at>now() AND NOT EXISTS
      (SELECT 1 FROM reserved_slots a WHERE a.slot_id=s.id)) available ON true
    WHERE p.workspace_id=$1 AND ($2::text IS NULL OR p.slug=$2)
    ORDER BY (p.doctor_id='doctor') DESC,p.doctor_id`,
    [actor.workspace, slug ?? null],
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

export async function slotsFor(
  actor: Actor,
  doctorId: string,
  serviceId?: string,
): Promise<Slot[]> {
  if (actor.role === "doctor" && doctorId !== actor.account)
    throw new BookingError("Schedule unavailable.");
  await db().query("SELECT medbook_roll_calendars($1,$2)", [actor.workspace, doctorId]);
  const { rows } = await db().query(
    `SELECT s.id,s.visit_type_id,s.starts_at, CASE WHEN a.slot_id IS NOT NULL THEN 'booked'
    WHEN s.blocked THEN 'blocked' ELSE 'open' END state
    FROM schedule_slots s LEFT JOIN reserved_slots a ON a.slot_id=s.id
    WHERE s.workspace_id=$1 AND s.doctor_id=$2 AND ($3::text IS NULL OR s.visit_type_id=$3)
    AND (s.published OR ($4='doctor' AND a.slot_id IS NOT NULL))
    AND s.starts_at>now() ORDER BY s.starts_at`,
    [actor.workspace, doctorId, serviceId ?? null, actor.role],
  );
  return rows.map((s) => ({ ...s, starts_at: s.starts_at.toISOString() }));
}
export async function workspaceFor(actor: Actor): Promise<Workspace> {
  const doctorId = actor.role === "doctor" ? actor.account : "doctor";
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
  return { actor, visits, slots, service: services.rows[0] };
}
type WalletReservation = {
  id: string;
  method: "ecocash" | "onemoney";
  mode: "paynow-test" | "simulator";
  scenario: TestScenario;
};

export async function book(
  actor: Actor,
  slot: string,
  profileSlug: string,
  wallet?: WalletReservation,
  email?: string,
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
  return transaction(async (client) => {
    const { rows } = await client.query(
      `SELECT v.fee_cents,v.currency,s.starts_at FROM schedule_slots s JOIN visit_types v
      ON (v.workspace_id,v.id)=(s.workspace_id,s.visit_type_id)
      JOIN doctor_profiles p ON (p.workspace_id,p.visit_type_id)=(s.workspace_id,s.visit_type_id)
      WHERE s.workspace_id=$1 AND s.id=$2 AND p.slug=$3 AND s.published AND NOT s.blocked AND s.starts_at>now() FOR UPDATE OF s`,
      [actor.workspace, slot, profileSlug],
    );
    if (!rows.length)
      throw new BookingError(
        "This time is unavailable. Please choose another.",
      );
    if (wallet && (rows[0].fee_cents <= 0 || rows[0].currency !== "USD"))
      throw new BookingError(
        "This consultation cannot be paid using a test wallet.",
      );
    const ref =
      "MB-" + randomUUID().replaceAll("-", "").slice(0, 12).toUpperCase();
    await client.query("SELECT medbook_expire_holds($1,$2)", [
      actor.workspace,
      slot,
    ]);
    const added = await client.query(
      `INSERT INTO appointments(workspace_id,reference,slot_id,patient_id,status,hold_until,notification_email,email_mode)
      SELECT $1,$2,$3,$4,CASE WHEN $5 THEN 'awaiting_payment' ELSE 'confirmed' END,
        CASE WHEN $5 THEN least(clock_timestamp()+interval '10 minutes',$6::timestamptz) END,$7,$8
      WHERE $6::timestamptz > clock_timestamp()
      ON CONFLICT (slot_id) WHERE status IN ('confirmed','awaiting_payment') DO NOTHING`,
      [
        actor.workspace,
        ref,
        slot,
        actor.account,
        Boolean(wallet),
        rows[0].starts_at,
        address || null,
        emailMode,
      ],
    );
    if (!added.rowCount)
      throw new BookingError(
        "Someone has already booked this time. Please choose another.",
      );
    await client.query(
      `INSERT INTO payments(workspace_id,reference,amount_cents,currency,method,status,mode,current_attempt)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [
        actor.workspace,
        ref,
        rows[0].fee_cents,
        rows[0].currency,
        wallet?.method ?? "clinic",
        wallet ? "pending" : "due",
        wallet?.mode ?? "clinic",
        wallet?.id ?? null,
      ],
    );
    if (wallet) {
      await client.query(
        "INSERT INTO payment_attempts(id,workspace_id,reference,scenario) VALUES ($1,$2,$3,$4)",
        [wallet.id, actor.workspace, ref, wallet.scenario],
      );
    }
    return ref;
  });
}
export async function setBlocked(actor: Actor, slot: string, blocked: boolean) {
  if (actor.role !== "doctor" || !/^\d{1,18}$/.test(slot))
    throw new BookingError("Doctor access required.");
  await transaction(async (client) => {
    const result = await client.query(
      "SELECT id FROM schedule_slots WHERE workspace_id=$1 AND doctor_id=$2 AND id=$3 AND published AND starts_at>now() FOR UPDATE",
      [actor.workspace, actor.account, slot],
    );
    if (!result.rowCount) throw new BookingError("Slot unavailable.");
    const occupied = await client.query(
      "SELECT 1 FROM reserved_slots WHERE slot_id=$1",
      [slot],
    );
    if (occupied.rowCount)
      throw new BookingError("A patient has already booked this time.");
    await client.query("UPDATE schedule_slots SET blocked=$1 WHERE id=$2", [
      blocked,
      slot,
    ]);
  });
}
export async function cancel(actor: Actor, reference: string) {
  if (actor.role !== "patient")
    throw new BookingError("Patient access required.");
  await transaction(async (client) => {
    const changed = await client.query(
      `UPDATE appointments a SET status='cancelled' FROM schedule_slots s
      WHERE a.workspace_id=$1 AND a.patient_id=$2 AND a.reference=$3
      AND (a.status='confirmed' OR (a.status='awaiting_payment' AND a.hold_until>clock_timestamp()))
      AND s.id=a.slot_id AND s.starts_at>now()`,
      [actor.workspace, actor.account, reference],
    );
    if (!changed.rowCount)
      throw new BookingError("This appointment cannot be cancelled.");
    await client.query(
      "UPDATE payments SET status='void' WHERE workspace_id=$1 AND reference=$2 AND method='clinic' AND status='due'",
      [actor.workspace, reference],
    );
  });
}

export async function reschedule(
  actor: Actor,
  reference: string,
  targetSlot: string,
  revision: number,
) {
  if (
    actor.role !== "doctor" ||
    !/^\d{1,18}$/.test(targetSlot) ||
    !Number.isSafeInteger(revision)
  )
    throw new BookingError("Choose an available time on your schedule.");
  try {
    await transaction(async (client) => {
      const current = await client.query(
        `SELECT a.slot_id,a.revision,s.visit_type_id FROM appointments a JOIN schedule_slots s ON s.id=a.slot_id
         WHERE a.workspace_id=$1 AND a.reference=$2 AND s.doctor_id=$3 AND a.status='confirmed'
           AND s.starts_at>clock_timestamp() FOR UPDATE OF a`,
        [actor.workspace, reference, actor.account],
      );
      const visit = current.rows[0];
      if (!visit)
        throw new BookingError(
          "Only a confirmed upcoming visit on your schedule can be moved.",
        );
      if (
        visit.slot_id === targetSlot &&
        (visit.revision === revision || visit.revision === revision + 1)
      )
        return;
      if (visit.revision !== revision)
        throw new BookingError(
          "This visit has changed. Check its current time.",
        );
      const destination = await client.query(
        `SELECT id FROM schedule_slots WHERE workspace_id=$1 AND doctor_id=$2 AND visit_type_id=$3
         AND id=$4 AND published AND NOT blocked AND starts_at>clock_timestamp() FOR UPDATE`,
        [actor.workspace, actor.account, visit.visit_type_id, targetSlot],
      );
      if (!destination.rowCount)
        throw new BookingError("That time is unavailable for this visit.");
      await client.query("SELECT medbook_expire_holds($1,$2)", [
        actor.workspace,
        targetSlot,
      ]);
      await client.query(
        "UPDATE appointments SET slot_id=$3,revision=revision+1 WHERE workspace_id=$1 AND reference=$2",
        [actor.workspace, reference, targetSlot],
      );
    });
  } catch (error) {
    if ((error as { code?: string }).code === "23505")
      throw new BookingError("That time is already reserved.");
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
     WHERE workspace_id=$1 AND reference=$2 AND attempt_id::text=$4`,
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
       SELECT 1 FROM doctors d WHERE d.workspace_id = c.workspace_id AND d.clinic_id = c.id AND d.id = $3
     )) ORDER BY c.id LIMIT 2`,
    [actor.workspace, actor.role, actor.account],
  );
  return rows.length === 1 ? rows[0].name : null;
}
