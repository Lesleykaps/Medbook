import { db as serviceDb } from "./service-database";
import { db, transaction } from "./clinic-database";
import { BookingError } from "./operations";
import { retentionReasons, outcomeByKind } from "./retention";
import { tokenDigest } from "./identity";
import type { Actor } from "./types";
import {
  languages,
  patientPhone,
  requestKinds,
  type PatientPreferences,
  type DataRequest,
  type RequestKind,
} from "./patient-fields";

function patient(actor: Actor) {
  if (actor.role !== "patient")
    throw new BookingError("Patient access required.");
}
export async function preferencesFor(
  actor: Actor,
  source = db(),
): Promise<PatientPreferences> {
  patient(actor);
  const { rows } = await source.query(
    `SELECT CASE WHEN l.email LIKE '%@guest.medbook.invalid' THEN p.guest_contact_email ELSE l.email END AS email,l.email_verified_at IS NOT NULL AS verified,
  COALESCE(p.phone,'') phone,COALESCE(p.language,'English') language,COALESCE(p.email_by_default,false) email_by_default,COALESCE(p.revision,0) revision,
  false AS guest
  FROM accounts a LEFT JOIN clinic_patient_contacts l ON (l.workspace_id,l.account_id)=(a.workspace_id,a.id) LEFT JOIN patient_preferences p ON (p.workspace_id,p.account_id)=(a.workspace_id,a.id)
  WHERE a.workspace_id=$1 AND a.id=$2`,
    [actor.workspace, actor.account],
  );
  if (!rows[0]) throw new BookingError("Account unavailable.");
  const login = await serviceDb().query<{ isolated_guest: boolean }>(
    `SELECT l.password_hash IS NULL AND l.email LIKE '%@guest.medbook.invalid' AS isolated_guest FROM patient_login_scope s
     JOIN pilot_logins l ON (l.workspace_id,l.account_id)=(s.login_workspace,s.login_account)
     WHERE s.workspace_id=$1 AND s.account_id=$2 LIMIT 1`,
    [actor.workspace, actor.account],
  );
  return { ...rows[0], guest: !rows[0].verified && Boolean(login.rows[0]?.isolated_guest) };
}
export async function savePreferences(
  actor: Actor,
  input: { phone: string; language: string; email: boolean; revision: number },
) {
  patient(actor);
  const phone = patientPhone(input.phone);
  if (phone === null)
    throw new BookingError(
      "Enter a Zimbabwe phone number, such as 0771234567 or +263771234567.",
    );
  if (!languages.some((l) => l === input.language))
    throw new BookingError("Choose a listed language.");
  return transaction(async (c) => {
    const {
      rows: [previous],
    } = await c.query(
      `SELECT l.email_verified_at FROM accounts a
   LEFT JOIN clinic_patient_contacts l ON (l.workspace_id,l.account_id)=(a.workspace_id,a.id)
   WHERE a.workspace_id=$1 AND a.id=$2 FOR UPDATE OF a`,
      [actor.workspace, actor.account],
    );
    const prior = await c.query(
      "SELECT revision,email_by_default FROM patient_preferences WHERE workspace_id=$1 AND account_id=$2",
      [actor.workspace, actor.account],
    );
    if (!previous || (prior.rows[0]?.revision ?? 0) !== input.revision)
      throw new BookingError(
        "Your preferences changed. Reload before saving again.",
      );
    if (input.email && !previous.email_verified_at)
      throw new BookingError("Verify your account email first.");
    await c.query(
      `INSERT INTO patient_preferences(workspace_id,account_id,phone,language,email_by_default) VALUES($1,$2,$3,$4,$5)
   ON CONFLICT(workspace_id,account_id) DO UPDATE SET phone=excluded.phone,language=excluded.language,email_by_default=excluded.email_by_default,revision=patient_preferences.revision+1`,
      [
        actor.workspace,
        actor.account,
        phone || null,
        input.language,
        input.email,
      ],
    );
    if ((prior.rows[0]?.email_by_default ?? false) !== input.email)
      await c.query(
        "INSERT INTO patient_preference_history(workspace_id,account_id,email_by_default) VALUES($1,$2,$3)",
        [actor.workspace, actor.account, input.email],
      );
  });
}
export async function ownConsentHistory(actor: Actor) {
  patient(actor);
  const { rows } = await db().query(
    "SELECT email_by_default,changed_at FROM patient_preference_history WHERE workspace_id=$1 AND account_id=$2 ORDER BY id DESC LIMIT 20",
    [actor.workspace, actor.account],
  );
  return rows.map((r) => ({
    enabled: r.email_by_default as boolean,
    at: r.changed_at.toISOString() as string,
  }));
}
export async function submitDataRequest(actor: Actor, kind: RequestKind) {
  patient(actor);
  if (!Object.hasOwn(requestKinds, kind))
    throw new BookingError("Select a request type.");
  await db().query(
    "INSERT INTO patient_data_requests(workspace_id,account_id,kind) VALUES($1,$2,$3) ON CONFLICT (workspace_id,account_id,kind) WHERE state<>'closed' DO NOTHING",
    [actor.workspace, actor.account, kind],
  );
}
export async function dataRequests(actor: Actor): Promise<DataRequest[]> {
  if (actor.role !== "patient" && actor.role !== "admin")
    throw new BookingError("Request unavailable.");
  const { rows } = await db().query(
    `SELECT r.id,r.kind,r.state,r.created_at,r.updated_at,r.revision,r.hold_reason,r.review_on::text,r.outcome,a.name AS patient FROM patient_data_requests r
   JOIN accounts a ON (a.workspace_id,a.id)=(r.workspace_id,r.account_id)
   WHERE r.workspace_id=$1 AND EXISTS(SELECT FROM accounts u WHERE u.workspace_id=$1 AND u.id=$3 AND u.role=$2 AND u.disabled_at IS NULL) AND ($2='admin' OR r.account_id=$3) ORDER BY r.created_at DESC`,
    [actor.workspace, actor.role, actor.account],
  );
  return rows.map((r) => ({
    ...r,
    created_at: r.created_at.toISOString(),
    updated_at: r.updated_at.toISOString(),
  }));
}
export async function advanceDataRequest(
  actor: Actor,
  id: string,
  from: string,
  change: { action?: string; reason?: string; reviewOn?: string; outcome?: string; revision?: number } = {},
) {
  if (
    actor.role !== "admin" ||
    !["received", "reviewing"].includes(from) ||
    !/^[a-f0-9-]{36}$/i.test(id)
  )
    throw new BookingError("Request unavailable.");
  await transaction(async c => {
    const {rows:[request]} = await c.query<{kind:RequestKind;hold_reason:string|null;revision:number}>(
      `SELECT r.kind,r.hold_reason,r.revision FROM patient_data_requests r JOIN accounts a ON a.workspace_id=r.workspace_id AND a.id=$3
       WHERE r.workspace_id=$1 AND r.id=$2 AND r.state=$4 AND a.role='admin' AND a.disabled_at IS NULL FOR UPDATE OF r FOR SHARE OF a`,
      [actor.workspace,id,actor.account,from]);
    if (!request || (change.revision !== undefined && request.revision !== change.revision)) throw new BookingError("This request changed. Refresh the list.");
    const action = change.action || (from === "received" ? "start" : "close");
    const onHold = action === "hold";
    const date = change.reviewOn ?? "";
    if (onHold && (from !== "reviewing" || request.kind !== "deletion" || !Object.hasOwn(retentionReasons,change.reason ?? "")
        || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0,10)!==date
        || date <= new Date(Date.now()+7200000).toISOString().slice(0,10)))
      throw new BookingError("Choose a retention reason and a future review date.");
    if (action === "release" && (!request.hold_reason || from !== "reviewing")) throw new BookingError("This request has no active hold.");
    if (action === "close" && (from !== "reviewing" || request.hold_reason || !(change.outcome === outcomeByKind[request.kind] || change.outcome === "request_withdrawn")))
      throw new BookingError("Release any retention hold and record the outcome before closing.");
    if (!["start","hold","release","close"].includes(action) || (action==="start" && from!=="received"))
      throw new BookingError("Choose a valid review action.");
    await c.query(`UPDATE patient_data_requests SET state=$4,hold_reason=$5,review_on=$6,outcome=$7,reviewer_id=$3,
      updated_at=clock_timestamp(),revision=revision+1 WHERE workspace_id=$1 AND id=$2`,
      [actor.workspace,id,actor.account,action==="close"?"closed":"reviewing",onHold?change.reason:null,onHold?date:null,action==="close"?change.outcome:null]);
  });
}
export async function endOtherSessions(actor: Actor, token: string) {
  patient(actor);
  const hash = tokenDigest(token);
  await serviceDb().query(
    `WITH current AS (
       SELECT COALESCE(m.login_workspace,s.workspace_id) AS ws,COALESCE(m.login_account,s.account_id) AS id
       FROM sessions s LEFT JOIN patient_clinic_memberships m USING(workspace_id,account_id)
       WHERE s.workspace_id=$1 AND s.account_id=$2 AND s.token_hash=$3 AND s.expires_at>now()
     ) DELETE FROM sessions s USING current WHERE s.token_hash<>$3 AND (
       (s.workspace_id,s.account_id)=(current.ws,current.id) OR EXISTS (
       SELECT FROM patient_clinic_memberships m WHERE (m.login_workspace,m.login_account)=(current.ws,current.id)
       AND (m.workspace_id,m.account_id)=(s.workspace_id,s.account_id)))`,
    [actor.workspace, actor.account, hash],
  );
}
export async function changeHistory(actor: Actor, reference: string) {
  patient(actor);
  const { rows } = await db().query(
    `SELECT h.event,h.previous_time,h.visit_time,h.created_at FROM appointment_changes h JOIN appointments a USING(workspace_id,reference)
 WHERE h.workspace_id=$1 AND h.reference=$2 AND a.patient_id=$3 ORDER BY h.id DESC`,
    [actor.workspace, reference, actor.account],
  );
  return rows.map((r) => ({
    event: String(r.event),
    previous_time: r.previous_time?.toISOString() as string | undefined,
    visit_time: r.visit_time.toISOString() as string,
    created_at: r.created_at.toISOString() as string,
  }));
}


export async function preparationFor(actor: Actor, reference: string) {
  patient(actor);
  const {rows} = await db().query<{answer:string;confirmed:string}>(`
    SELECT i.answer,i.confirmed FROM appointments a JOIN schedule_slots s ON s.id=a.slot_id
    JOIN doctors d ON (d.workspace_id,d.id)=(s.workspace_id,s.doctor_id)
    JOIN clinic_directory_information i ON (i.workspace_id,i.clinic_id,i.topic)=(d.workspace_id,d.clinic_id,'preparation')
    WHERE a.workspace_id=$1 AND a.patient_id=$2 AND a.reference=$3 AND a.status IN ('pending_review','confirmed','checked_in')`,
    [actor.workspace,actor.account,reference]);
  return rows[0]??null;
}
