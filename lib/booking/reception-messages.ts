import { db, transaction } from "./clinic-database";
import { BookingError } from "./operations";
import type { Actor, VisitNotice } from "./types";
export type DeskNotice = {
  id: string;
  reference: string;
  kind: VisitNotice["kind"];
  status: "failed" | "scheduled" | "sending" | "accepted" | "delivered";
  attempts: number;
  due: string;
  retryable: boolean;
  handled: boolean;
  escalated: boolean;
};
// Keep the active staff check from reception_scope, but join the base tables:
// the clinic role may read the view but cannot lock rows through it.
const noticeScope = `FROM appointment_notifications n JOIN appointments a ON (a.workspace_id,a.reference)=(n.workspace_id,n.reference)
 JOIN schedule_slots s ON s.id=a.slot_id JOIN doctors d ON (d.workspace_id,d.id)=(s.workspace_id,s.doctor_id)
 JOIN reception_assignments r ON (r.workspace_id,r.clinic_id)=(d.workspace_id,d.clinic_id)
 JOIN accounts staff ON (staff.workspace_id,staff.id)=(r.workspace_id,r.account_id) AND staff.role='receptionist' AND staff.disabled_at IS NULL
 LEFT JOIN notification_followups f ON f.notice_id=n.id LEFT JOIN notification_escalations e ON e.notice_id=n.id
 WHERE r.workspace_id=$1 AND r.account_id=$2 AND n.channel='email' AND n.revision=a.revision
 AND medbook_current_notice(n.kind,a.status,s.starts_at,a.request_deadline)
`;
export async function deskMessages(actor: Actor, includeDelivered = false): Promise<DeskNotice[]> {
  if (actor.role !== "receptionist")
    throw new BookingError("Reception access required.");
  const { rows } = await db().query(
    `SELECT n.id,n.reference,n.kind,n.status,n.attempts,n.due_at,
  (n.status='failed' AND n.provider_id IS NULL AND n.attempts<10 AND n.first_attempt_at>now()-interval '23 hours') retryable,
  f.notice_id IS NOT NULL handled,e.notice_id IS NOT NULL escalated ${noticeScope}
    AND (n.status='failed' OR (n.status IN ('scheduled','sending','accepted') AND n.attempts>0)
      OR ($3::boolean AND n.status='delivered' AND n.updated_at > now()-interval '7 days'))
    ORDER BY CASE WHEN n.status='failed' AND f.notice_id IS NULL THEN 0 WHEN n.status='delivered' THEN 2 ELSE 1 END,n.updated_at DESC LIMIT 150`,
    [actor.workspace, actor.account, includeDelivered],
  );
  return rows.map((v) => ({ ...v, due: v.due_at.toISOString() }));
}
export async function followUpNotice(actor: Actor, id: string, action: string) {
  if (
    actor.role !== "receptionist" ||
    !["retry", "handled", "escalate"].includes(action) ||
    !/^[\da-f-]{36}$/i.test(id)
  )
    throw new BookingError("Message unavailable.");
  return transaction(async (c) => {
    const { rows } = await c.query(
      `SELECT n.id,n.provider_id,n.attempts,n.first_attempt_at>now()-interval '23 hours' AS safe_window,
   medbook_current_notice(n.kind,a.status,s.starts_at,a.request_deadline) AS current_time, f.notice_id IS NOT NULL handled,e.notice_id IS NOT NULL escalated ${noticeScope} AND n.id=$3 AND n.status='failed' FOR UPDATE OF a,n FOR SHARE OF r,staff`,
      [actor.workspace, actor.account, id],
    );
    const n = rows[0];
    if (!n)
      throw new BookingError(
        "Refresh the queue to see the latest delivery status.",
      );
    if (n.escalated)
      throw new BookingError("This message is with the clinic administrator.");
    if (action === "escalate") {
      if (n.handled)
        throw new BookingError("This message was already followed up.");
      await c.query(
        "INSERT INTO notification_escalations(notice_id,workspace_id,raised_by) VALUES($1,$2,$3) ON CONFLICT DO NOTHING",
        [id, actor.workspace, actor.account],
      );
      return;
    }
    if (action === "handled") {
      await c.query(
        "INSERT INTO notification_followups(notice_id,workspace_id,handled_by) VALUES($1,$2,$3) ON CONFLICT DO NOTHING",
        [id, actor.workspace, actor.account],
      );
      return;
    }
    if (
      n.handled ||
      n.provider_id ||
      !n.safe_window ||
      !n.current_time ||
      n.attempts >= 10
    )
      throw new BookingError(
        "Use the clinic’s approved follow-up channel for this message.",
      );
    await c.query(
      "UPDATE appointment_notifications SET status='scheduled',next_attempt_at=now(),updated_at=now() WHERE id=$1",
      [id],
    );
  });
}
export async function reminderSettings(actor: Actor) {
  if (actor.role !== "admin")
    throw new BookingError("Clinic administrator access required.");
  const { rows } = await db().query<{
    id: string;
    name: string;
    day_before: boolean;
    two_hours: boolean;
    revision: number;
  }>(
    `SELECT c.id,c.name,COALESCE(s.day_before,true) day_before,COALESCE(s.two_hours,false) two_hours,COALESCE(s.revision,0) revision FROM clinics c LEFT JOIN clinic_reminder_settings s ON (s.workspace_id,s.clinic_id)=(c.workspace_id,c.id) WHERE c.workspace_id=$1 AND EXISTS(SELECT FROM accounts u WHERE u.workspace_id=$1 AND u.id=$2 AND u.role='admin' AND u.disabled_at IS NULL) ORDER BY c.name`,
    [actor.workspace, actor.account],
  );
  return rows;
}
export async function saveReminderSettings(
  actor: Actor,
  clinic: string,
  revision: number,
  day: boolean,
  two: boolean,
) {
  if (actor.role !== "admin" || !Number.isSafeInteger(revision) || revision < 0)
    throw new BookingError("Clinic administrator access required.");
  await transaction(async (c) => {
    const k = await c.query(
      "SELECT c.id FROM clinics c JOIN accounts u ON u.workspace_id=c.workspace_id AND u.id=$3 AND u.role=\'admin\' AND u.disabled_at IS NULL WHERE c.workspace_id=$1 AND c.id=$2 FOR UPDATE OF c FOR SHARE OF u",
      [actor.workspace, clinic, actor.account],
    );
    if (!k.rowCount) throw new BookingError("Clinic unavailable.");
    const s = await c.query(
      "SELECT revision FROM clinic_reminder_settings WHERE workspace_id=$1 AND clinic_id=$2",
      [actor.workspace, clinic],
    );
    if ((s.rows[0]?.revision ?? 0) !== revision)
      throw new BookingError(
        "The timing changed in another session. Reload the settings.",
      );
    await c.query(
      `INSERT INTO clinic_reminder_settings(workspace_id,clinic_id,day_before,two_hours,updated_by) VALUES($1,$2,$3,$4,$5)
   ON CONFLICT(workspace_id,clinic_id) DO UPDATE SET day_before=excluded.day_before,two_hours=excluded.two_hours,updated_by=excluded.updated_by,updated_at=now(),revision=clinic_reminder_settings.revision+1`,
      [actor.workspace, clinic, day, two, actor.account],
    );
  });
}

export async function clinicEscalations(actor: Actor) {
  if (actor.role !== "admin")
    throw new BookingError("Clinic administrator access required.");
  const { rows } = await db().query<{
    id: string;
    reference: string;
    kind: VisitNotice["kind"];
    closed: boolean;
    current: boolean;
  }>(
    `SELECT n.id,n.reference,n.kind,f.notice_id IS NOT NULL closed,n.revision=a.revision AS current
   FROM notification_escalations e JOIN appointment_notifications n ON (n.id,n.workspace_id)=(e.notice_id,e.workspace_id)
   JOIN appointments a ON (a.workspace_id,a.reference)=(n.workspace_id,n.reference) LEFT JOIN notification_followups f ON f.notice_id=n.id
   WHERE e.workspace_id=$1 AND EXISTS(SELECT FROM accounts u WHERE u.workspace_id=$1 AND u.id=$2 AND u.role='admin' AND u.disabled_at IS NULL) ORDER BY (f.notice_id IS NULL) DESC,e.raised_at DESC LIMIT 150`,
    [actor.workspace, actor.account],
  );
  return rows;
}
export async function finishEscalation(actor: Actor, id: string) {
  if (actor.role !== "admin" || !/^[\da-f-]{36}$/i.test(id))
    throw new BookingError("Clinic administrator access required.");
  const result = await db().query(
    `WITH scoped AS (SELECT notice_id,workspace_id FROM notification_escalations WHERE workspace_id=$1 AND notice_id=$2 AND EXISTS(SELECT FROM accounts u WHERE u.workspace_id=$1 AND u.id=$3 AND u.role='admin' AND u.disabled_at IS NULL FOR SHARE)), handled AS
    (INSERT INTO notification_followups(notice_id,workspace_id,handled_by) SELECT notice_id,workspace_id,$3 FROM scoped ON CONFLICT DO NOTHING)
    SELECT notice_id FROM scoped`,
    [actor.workspace, id, actor.account],
  );
  if (!result.rowCount) throw new BookingError("Message unavailable.");
}
