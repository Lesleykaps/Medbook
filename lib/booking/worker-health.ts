import { timingSafeEqual } from "node:crypto";
import type { Pool } from "pg";

export function monitorAuthorized(value: string | null, secret?: string) {
  if (!secret || secret.length < 32 || !value) return false;
  const expected = Buffer.from("Bearer " + secret);
  const actual = Buffer.from(value);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export const notificationReadyLimitSeconds = 10 * 60;
export const notificationFailureWindowSeconds = 30 * 60;

export async function bookingWorkerHealth(db: Pick<Pool, "query">, workspace: string | null = null) {
  // Count only actionable current work. Do not report clinic, booking,
  // recipient, provider or patient identifiers to the monitor.
  const { rows: [row] } = await db.query<{
    oldest_ready_seconds: number;
    ready_count: number;
    recent_failures: number;
    overdue_holds: number;
  }>(`
    WITH actionable AS (
      SELECT greatest(n.due_at,n.next_attempt_at) AS ready_at,n.status,n.updated_at
      FROM appointment_notifications n
      JOIN appointments a USING(workspace_id,reference)
      JOIN schedule_slots s ON s.id=a.slot_id AND s.workspace_id=a.workspace_id
      WHERE ((n.status IN ('scheduled','sending','accepted') AND n.due_at<=statement_timestamp() AND n.next_attempt_at<=statement_timestamp())
        OR (n.status='failed' AND n.updated_at>=statement_timestamp()-make_interval(secs=>$1)))
        AND ($3::uuid IS NULL OR n.workspace_id=$3)
        AND a.revision=n.revision AND s.starts_at=n.visit_at
        AND medbook_current_notice(n.kind,a.status,s.starts_at,a.request_deadline)
    )
    SELECT
      COALESCE(floor(extract(epoch FROM statement_timestamp()-min(ready_at) FILTER (WHERE status<>'failed'))),0)::int AS oldest_ready_seconds,
      count(*) FILTER (WHERE status<>'failed')::int AS ready_count,
      count(*) FILTER (WHERE status='failed')::int AS recent_failures,
      (SELECT count(*)::int FROM appointments
       WHERE status IN ('awaiting_payment','pending_review') AND ($3::uuid IS NULL OR workspace_id=$3)
       AND hold_until<=statement_timestamp()-make_interval(secs=>$2)) AS overdue_holds
    FROM actionable`,
    [notificationFailureWindowSeconds, notificationReadyLimitSeconds, workspace],
  );
  return {
    status: row.oldest_ready_seconds >= notificationReadyLimitSeconds ||
      row.recent_failures > 0 || row.overdue_holds > 0 ? "degraded" : "healthy",
    oldestReadySeconds: row.oldest_ready_seconds,
    readyCount: row.ready_count,
    recentFailures: row.recent_failures,
    overdueHolds: row.overdue_holds,
  };
}
