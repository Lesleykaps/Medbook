import { db } from "./clinic-database";
import type { Actor } from "./types";
export async function moveTimes(actor: Actor, reference: string) {
  const { rows } = await db().query<{
    reference: string;
    id: string;
    starts_at: Date;
  }>(
    `SELECT ap.reference,s.id,s.starts_at FROM appointments ap JOIN schedule_slots src ON src.id=ap.slot_id
 JOIN doctors d ON (d.workspace_id,d.id)=(src.workspace_id,src.doctor_id)
 JOIN accounts u ON u.workspace_id=ap.workspace_id AND u.id=$2 AND u.role=$3 AND u.disabled_at IS NULL
 JOIN schedule_slots s ON (s.workspace_id,s.doctor_id,s.visit_type_id)=(src.workspace_id,src.doctor_id,src.visit_type_id)
 JOIN patient_visit_rules rules ON (rules.workspace_id,rules.reference)=(ap.workspace_id,ap.reference)
 WHERE ap.workspace_id=$1 AND ap.reference=$4
 AND ap.status='confirmed' AND src.starts_at>now() AND s.published AND s.starts_at>now() AND s.id<>src.id
 AND ((u.role='doctor' AND d.practitioner_id=u.id) OR (u.role='patient' AND ap.patient_id=u.id AND rules.move_notice_minutes IS NOT NULL AND
 src.starts_at>=now()+make_interval(mins=>rules.move_notice_minutes) AND s.starts_at>=now()+make_interval(mins=>rules.move_notice_minutes))
 OR (u.role='receptionist' AND EXISTS(SELECT FROM reception_scope r WHERE (r.workspace_id,r.clinic_id,r.account_id)=(d.workspace_id,d.clinic_id,u.id))))
 AND medbook_move_option($1,ap.reference,s.id)
 ORDER BY s.starts_at`,
    [actor.workspace, actor.account, actor.role, reference],
  );
  return rows.map((r) => ({ ...r, starts_at: r.starts_at.toISOString() }));
}
