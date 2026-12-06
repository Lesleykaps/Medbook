import { send } from "@vercel/queue";
import { poolFor } from "./database";
import { runBookingJobs } from "../../scripts/booking-worker.mjs";

const topic = "medbook-booking-jobs";

export async function signalBookingWorker() {
  if (process.env.MEDBOOK_WORKER_MODE !== "queue") return;
  try {
    await send(topic, {});
  } catch {
    // The booking and its notifications are committed. The daily sweep repairs a missed signal; independent monitoring detects overdue work.
    console.error("Booking worker wake-up deferred to recovery.");
  }
}

export async function processBookingQueue() {
  const pool = poolFor(process.env.MEDBOOK_WORKER_DATABASE_URL);
  await runBookingJobs(pool);
  const { rows } = await pool.query<{ due: Date | null }>(`
    SELECT least(
      (SELECT min(hold_until) FROM appointments WHERE status IN ('awaiting_payment','pending_review')),
      (SELECT min(greatest(due_at,next_attempt_at)) FROM appointment_notifications
       WHERE status IN ('scheduled','sending','accepted'))
    ) AS due`);
  if (!rows[0].due) return;
  const now = Date.now();
  // A fresh minute allows another batch when more than 40 notices were ready.
  const wake =
    Math.ceil(Math.max(now + 1000, rows[0].due.getTime()) / 60000) * 60000;
  const delaySeconds = Math.min(
    6 * 86400,
    Math.max(1, Math.ceil((wake - now) / 1000)),
  );
  await send(
    topic,
    {},
    {
      delaySeconds,
      retentionSeconds: 7 * 86400,
      idempotencyKey: "wake-" + Math.round((now + delaySeconds * 1000) / 60000),
    },
  );
}
