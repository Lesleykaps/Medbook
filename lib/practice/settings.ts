import { randomUUID } from "node:crypto";
import { db, transaction } from "@/lib/booking/clinic-database";
import { requireExpansion } from "@/lib/billing/entitlements";
import { BookingError } from "@/lib/booking/operations";
import type { Actor, BookingMode } from "@/lib/booking/types";
import { validDay } from "@/lib/booking/reception-types";
import {
  branchesFor,
  managementAccess,
  assertBranch,
  audit,
  changeReason,
  type Queryable,
} from "./access";

export type Offering = {
  id: string;
  name: string;
  person: string;
  branch: string;
  service: string;
  fee: number;
  minutes: number;
  buffer: number;
  lead: number;
  horizon: number;
  revision: number;
  active: boolean;
  booking_mode: BookingMode;
};
export async function offeringsFor(
  actor: Actor,
  c: Queryable = db(),
): Promise<Offering[]> {
  const branches = await branchesFor(actor, c);
  return (
    await c.query<Offering>(
      `SELECT d.id,a.name,d.practitioner_id AS person,d.clinic_id AS branch,v.name AS service,v.fee_cents AS fee,v.minutes,
 k.buffer_minutes AS buffer,k.lead_minutes AS lead,k.horizon_days AS horizon,k.booking_mode,k.revision,a.disabled_at IS NULL AS active
 FROM doctors d JOIN accounts a ON (a.workspace_id,a.id)=(d.workspace_id,d.practitioner_id) JOIN doctor_profiles p ON (p.workspace_id,p.doctor_id)=(d.workspace_id,d.id)
 JOIN visit_types v ON (v.workspace_id,v.id)=(p.workspace_id,p.visit_type_id) JOIN doctor_calendars k ON (k.workspace_id,k.doctor_id)=(d.workspace_id,d.id)
 WHERE d.workspace_id=$1 AND d.clinic_id=ANY($2::text[]) AND ($3<>'doctor' OR d.practitioner_id=$4) ORDER BY a.name,v.name,d.id`,
      [actor.workspace, branches.map((b) => b.id), actor.role, actor.account],
    )
  ).rows;
}
export type BranchDraft = {
  id?: string;
  revision: number;
  name: string;
  city: string;
  move: number | null;
  cancel: number;
  requestHours?: number;
};
const short = (s: string) =>
  typeof s === "string" && s.trim().length > 0 && s.trim().length <= 120;
const integer = (n: number, min: number, max: number) =>
  Number.isInteger(n) && n >= min && n <= max;
export async function branchPolicy(ws: string, branch: string) {
  const { rows } = await db().query(
    "SELECT p.move_notice_minutes,COALESCE(p.cancel_notice_minutes,0) cancel_notice_minutes,c.request_hours FROM clinics c LEFT JOIN clinic_change_policies p ON (p.workspace_id,p.clinic_id)=(c.workspace_id,c.id) WHERE c.workspace_id=$1 AND c.id=$2",
    [ws, branch],
  );
  return (
    rows[0] ?? {
      move_notice_minutes: null,
      cancel_notice_minutes: 0,
      request_hours: 24,
    }
  );
}
export async function saveBranch(actor: Actor, b: BranchDraft, reason: string) {
  if (b.requestHours !== undefined && !integer(b.requestHours, 1, 72))
    throw new BookingError(
      "Choose a request review window from 1 to 72 hours.",
    );
  if (
    !short(b.name) ||
    !short(b.city) ||
    !integer(b.cancel, 0, 10080) ||
    (b.move !== null && !integer(b.move, 0, 10080))
  )
    throw new BookingError(
      "Enter a branch name, city and notice periods from 0 to 10080 minutes.",
    );
  return transaction(async (c) => {
    await managementAccess(actor, c, true);
    const id = b.id || "branch-" + randomUUID().slice(0, 12);
    if (b.id) {
      const saved = await c.query(
        "UPDATE clinics SET name=$3,city=$4,request_hours=COALESCE($6,request_hours),revision=revision+1 WHERE workspace_id=$1 AND id=$2 AND revision=$5 RETURNING id",
        [
          actor.workspace,
          id,
          b.name.trim(),
          b.city.trim(),
          b.revision,
          b.requestHours ?? null,
        ],
      );
      if (!saved.rowCount)
        throw new BookingError(
          "Branch settings changed. Reload before saving.",
        );
    } else {
      await requireExpansion(c, actor.workspace, "branch");
      if (
        (
          await c.query(
            "SELECT FROM clinics WHERE workspace_id=$1 AND lower(name)=lower($2)",
            [actor.workspace, b.name.trim()],
          )
        ).rowCount
      )
        throw new BookingError("A branch already has that name.");
      await c.query(
        "INSERT INTO clinics(workspace_id,id,name,city,request_hours) VALUES($1,$2,$3,$4,$5)",
        [
          actor.workspace,
          id,
          b.name.trim(),
          b.city.trim(),
          b.requestHours ?? 24,
        ],
      );
    }
    await c.query(
      "INSERT INTO clinic_change_policies VALUES($1,$2,$3,$4) ON CONFLICT(workspace_id,clinic_id) DO UPDATE SET move_notice_minutes=excluded.move_notice_minutes,cancel_notice_minutes=excluded.cancel_notice_minutes",
      [actor.workspace, id, b.move, b.cancel],
    );
    await audit(
      c,
      actor,
      b.id ? "branch_updated" : "branch_created",
      id,
      id,
      changeReason(reason),
    );
    return id;
  });
}
export type ServiceDraft = {
  service: string;
  fee: number;
  minutes: number;
  buffer: number;
  lead: number;
  horizon: number;
  bookingMode?: string;
};
function validateService(s: ServiceDraft) {
  if (
    s.bookingMode !== undefined &&
    !["instant", "request"].includes(s.bookingMode)
  )
    throw new BookingError("Choose instant booking or practitioner review.");
  if (!short(s.service) || !integer(s.fee, 0, 10000000))
    throw new BookingError("Enter a service name and a valid USD fee.");
  if (
    !integer(s.minutes, 15, 180) ||
    s.minutes % 15 ||
    !integer(s.buffer, 0, 120) ||
    s.buffer % 15
  )
    throw new BookingError(
      "Duration and buffer use 15-minute increments. Visits can last 15–180 minutes.",
    );
  if (!integer(s.lead, 0, 10080) || !integer(s.horizon, 1, 120))
    throw new BookingError(
      "Lead time must be 0–10080 minutes and the booking horizon 1–120 days.",
    );
}
export async function createOffering(
  c: Queryable,
  ws: string,
  branch: string,
  person: string,
  s: ServiceDraft,
  discipline?: string,
) {
  validateService(s);
  await assertBranch(c, ws, branch);
  const {
    rows: [account],
  } = await c.query(
    "SELECT name FROM accounts WHERE workspace_id=$1 AND id=$2 AND role='doctor' AND disabled_at IS NULL",
    [ws, person],
  );
  if (!account) throw new BookingError("Choose an active practitioner.");
  const {
    rows: [base],
  } = await c.query(
    `SELECT d.speciality,d.practitioner_id,p.* FROM doctors d JOIN doctor_profiles p ON (p.workspace_id,p.doctor_id)=(d.workspace_id,d.id) WHERE d.workspace_id=$1 AND d.id=$2`,
    [ws, person],
  );
  if (base && base.practitioner_id !== person)
    throw new BookingError("Choose the named practitioner.");
  const duplicate = await c.query(
    `SELECT FROM doctors d JOIN visit_types v ON (v.workspace_id,v.doctor_id)=(d.workspace_id,d.id) WHERE d.workspace_id=$1 AND d.clinic_id=$2 AND d.practitioner_id=$3 AND lower(v.name)=lower($4)`,
    [ws, branch, person, s.service.trim()],
  );
  if (duplicate.rowCount)
    throw new BookingError(
      "This practitioner already offers that service at this branch.",
    );
  const id = base ? "offering-" + randomUUID().slice(0, 16) : person,
    visit = "visit-" + randomUUID().slice(0, 16);
  if (!base && !short(discipline ?? ""))
    throw new BookingError("Enter the practitioner’s discipline.");
  if (base)
    await c.query(
      "INSERT INTO accounts(workspace_id,id,role,name) VALUES($1,$2,'doctor',$3)",
      [ws, id, account.name],
    );
  await c.query(
    "INSERT INTO doctors(workspace_id,id,clinic_id,speciality,practitioner_id) VALUES($1,$2,$3,$4,$5)",
    [ws, id, branch, base?.speciality ?? discipline, person],
  );
  await c.query("INSERT INTO visit_types VALUES($1,$2,$3,$4,$5,$6,'USD')", [
    ws,
    visit,
    id,
    s.service.trim(),
    s.minutes,
    s.fee,
  ]);
  await c.query(
    "INSERT INTO doctor_profiles VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)",
    [
      ws,
      id,
      id,
      visit,
      base?.discipline ?? discipline,
      base?.biography ?? "",
      base?.languages ?? [],
      base?.qualifications ?? "",
      base?.portrait ?? null,
    ],
  );
  await c.query(
    "INSERT INTO doctor_calendars(workspace_id,doctor_id,buffer_minutes,lead_minutes,horizon_days,booking_mode) VALUES($1,$2,$3,$4,$5,$6)",
    [ws, id, s.buffer, s.lead, s.horizon, s.bookingMode ?? "instant"],
  );
  return id;
}
export async function addOffering(
  actor: Actor,
  branch: string,
  person: string,
  s: ServiceDraft,
  reason: string,
) {
  return transaction(async (c) => {
    await managementAccess(actor, c, true);
    await requireExpansion(c, actor.workspace, "service");
    const id = await createOffering(c, actor.workspace, branch, person, s);
    await audit(c, actor, "service_added", id, branch, changeReason(reason));
    return id;
  });
}
export async function saveOffering(
  actor: Actor,
  id: string,
  revision: number,
  s: ServiceDraft,
  reason: string,
) {
  validateService(s);
  return transaction(async (c) => {
    await managementAccess(actor, c, true);
    const {
      rows: [row],
    } = await c.query(
      "SELECT p.visit_type_id,d.clinic_id,k.revision FROM doctor_profiles p JOIN doctor_calendars k USING(workspace_id,doctor_id) JOIN doctors d ON (d.workspace_id,d.id)=(p.workspace_id,p.doctor_id) WHERE p.workspace_id=$1 AND p.doctor_id=$2 FOR UPDATE OF k",
      [actor.workspace, id],
    );
    if (!row || row.revision !== revision)
      throw new BookingError(
        "This service changed. Reload its saved settings.",
      );
    await c.query(
      "UPDATE visit_types SET name=$3,minutes=$4,fee_cents=$5 WHERE workspace_id=$1 AND id=$2",
      [actor.workspace, row.visit_type_id, s.service.trim(), s.minutes, s.fee],
    );
    await c.query(
      "UPDATE doctor_calendars SET buffer_minutes=$3,lead_minutes=$4,horizon_days=$5,booking_mode=COALESCE($6,booking_mode),revision=revision+1 WHERE workspace_id=$1 AND doctor_id=$2",
      [actor.workspace, id, s.buffer, s.lead, s.horizon, s.bookingMode ?? null],
    );
    await c.query("SELECT medbook_publish_calendar($1,$2,true)", [
      actor.workspace,
      id,
    ]);
    await audit(
      c,
      actor,
      "service_updated",
      id,
      row.clinic_id,
      changeReason(reason),
    );
  });
}
export async function exceptionHours(actor: Actor, id: string) {
  if (!(await offeringsFor(actor)).some((o) => o.id === id))
    throw new BookingError("Schedule unavailable.");
  return (
    await db().query<{ day: string; start: number; end: number }>(
      "SELECT day::text,start_minute AS start,end_minute AS end FROM exceptional_hours WHERE workspace_id=$1 AND doctor_id=$2 AND day>=(now() AT TIME ZONE 'Africa/Harare')::date ORDER BY day,start_minute",
      [actor.workspace, id],
    )
  ).rows;
}
export async function saveException(
  actor: Actor,
  id: string,
  revision: number,
  day: string,
  start: number,
  end: number,
  remove: boolean,
) {
  if (
    !validDay(day) ||
    (!remove &&
      (!integer(start, 0, 1425) ||
        !integer(end, 15, 1440) ||
        start % 15 ||
        end % 15 ||
        start >= end))
  )
    throw new BookingError(
      "Choose a date and a valid opening and closing time in 15-minute increments.",
    );
  return transaction(async (c) => {
    if (!["admin", "doctor"].includes(actor.role))
      throw new BookingError("Schedule access required.");
    const {
      rows: [k],
    } = await c.query(
      `SELECT k.revision,d.clinic_id,$4::date>=(now() AT TIME ZONE 'Africa/Harare')::date AS upcoming FROM doctor_calendars k JOIN doctors d ON (d.workspace_id,d.id)=(k.workspace_id,k.doctor_id)
 JOIN accounts a ON a.workspace_id=d.workspace_id AND a.id=$3 AND a.disabled_at IS NULL AND (a.role='admin' OR (a.role='doctor' AND d.practitioner_id=a.id))
 WHERE k.workspace_id=$1 AND k.doctor_id=$2 FOR UPDATE OF k FOR SHARE OF a`,
      [actor.workspace, id, actor.account, day],
    );
    if (!k || k.revision !== revision || !k.upcoming)
      throw new BookingError(
        "Choose an upcoming date and reload the saved hours.",
      );
    if (remove)
      await c.query(
        "DELETE FROM exceptional_hours WHERE workspace_id=$1 AND doctor_id=$2 AND day=$3",
        [actor.workspace, id, day],
      );
    else {
      if (
        (
          await c.query(
            "SELECT FROM doctor_days_off WHERE workspace_id=$1 AND doctor_id=$2 AND day=$3",
            [actor.workspace, id, day],
          )
        ).rowCount
      )
        throw new BookingError(
          "Remove this day off before adding special hours.",
        );
      if (
        (
          await c.query(
            "SELECT FROM exceptional_hours WHERE workspace_id=$1 AND doctor_id=$2 AND day=$3 AND start_minute<$5 AND end_minute>$4",
            [actor.workspace, id, day, start, end],
          )
        ).rowCount
      )
        throw new BookingError(
          "These special hours overlap an existing period.",
        );
      await c.query("INSERT INTO exceptional_hours VALUES($1,$2,$3,$4,$5)", [
        actor.workspace,
        id,
        day,
        start,
        end,
      ]);
    }
    await c.query(
      "UPDATE doctor_calendars SET revision=revision+1 WHERE workspace_id=$1 AND doctor_id=$2",
      [actor.workspace, id],
    );
    await c.query("SELECT medbook_publish_calendar($1,$2,true)", [
      actor.workspace,
      id,
    ]);
    await audit(
      c,
      actor,
      "exception_hours_updated",
      id,
      k.clinic_id,
      "scheduling",
    );
  });
}
