import pg from "pg";
import { setTimeout as delay } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { runMobileDeliveries } from "./mobile-delivery.mjs";
import { matchesPilotInbox, resendPilotInbox } from "../lib/booking/email.mjs";

import { receiptKey, receiptTag } from "../lib/booking/delivery-signature.mjs";

const dateFormat = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Africa/Harare",
  dateStyle: "full",
  timeStyle: "short",
});
const subjects = {
  request_received: "Appointment request received",
  request_declined: "Appointment request declined",
  request_expired: "Appointment request expired",
  request_withdrawn: "Appointment request withdrawn",
  confirmation: "Appointment confirmed",
  reschedule: "Appointment rescheduled",
  reminder: "Appointment reminder",
  cancellation: "Appointment cancelled",
};

async function emailOutcome(notice, env, fetcher) {
  if (notice.email_mode === "preview") return { status: "preview" };
  const testing = env.MEDBOOK_EMAIL_MODE === "resend-test";
  const inbox = testing ? resendPilotInbox(env) : null;
  if (
    (env.MEDBOOK_EMAIL_MODE !== "resend" && !testing) ||
    (testing && !inbox) ||
    !env.RESEND_API_KEY ||
    !env.MEDBOOK_EMAIL_FROM
  )
    throw new Error("Sender unavailable");
  if (
    inbox &&
    !notice.provider_id &&
    !matchesPilotInbox(notice.notification_email, inbox)
  )
    return { status: "preview" };
  const headers = { Authorization: "Bearer " + env.RESEND_API_KEY };
  const options = {
    headers,
    redirect: "error",
    signal: AbortSignal.timeout(6000),
  };
  let url = "https://api.resend.com/emails";
  if (notice.provider_id) {
    url += "/" + encodeURIComponent(notice.provider_id);
  } else {
    headers["Content-Type"] = "application/json";
    headers["Idempotency-Key"] = "medbook/" + notice.id;
    const title = subjects[notice.kind];
    const key = receiptKey(env);
    options.method = "POST";
    options.body = JSON.stringify({
      from: env.MEDBOOK_EMAIL_FROM,
      to: [inbox ?? notice.notification_email],
      ...(key ? {tags: [{ name: "medbook_notice", value: receiptTag(key, notice.id) }]} : {}),
      subject: (testing ? "MedBook pilot test · " : "MedBook · ") + title,
      text: [
        ...(testing ? ["This is a MedBook test booking.", ""] : []),
        title,
        dateFormat.format(notice.visit_at) + " CAT",
        "Booking reference " + notice.reference,
        "You can find the details in My appointments.",
      ].join("\n"),
    });
  }
  const response = await fetcher(url, options);
  if (!response.ok) throw new Error("Provider unavailable");
  const body = await response.json();
  if (!notice.provider_id) {
    if (typeof body.id !== "string" || !body.id)
      throw new Error("Missing receipt");
    return { status: "accepted", providerId: body.id };
  }
  if (body.id !== notice.provider_id) throw new Error("Mismatched receipt");
  if (["delivered", "opened", "clicked"].includes(body.last_event))
    return { status: "delivered" };
  if (
    ["bounced", "failed", "suppressed", "canceled", "complained"].includes(
      body.last_event,
    )
  )
    return { status: "failed" };
  return { status: "accepted" };
}

async function processNotice(pool, env, fetcher, workspace) {
  // Commit the lease and the original attempt time before making a provider request.
  const claim = await pool.query(
    `WITH next AS (
       SELECT id FROM appointment_notifications WHERE status IN ('scheduled','sending','accepted')
         AND due_at<=now() AND next_attempt_at<=now() AND ($1::uuid IS NULL OR workspace_id=$1)
         AND (NOT $2::boolean OR status<>'accepted' OR channel<>'email')
       ORDER BY due_at,id LIMIT 1 FOR UPDATE SKIP LOCKED
     ) UPDATE appointment_notifications n SET status=CASE WHEN provider_id IS NULL THEN 'sending' ELSE 'accepted' END,
         first_attempt_at=COALESCE(first_attempt_at,now()),attempts=attempts+1,next_attempt_at=now()+interval '1 minute'
       FROM next WHERE n.id=next.id RETURNING n.id,n.workspace_id,n.reference`,
    [workspace, Boolean(receiptKey(env))],
  );
  const job = claim.rows[0];
  if (!job) return false;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    // Take locks in the same order as rescheduling and cancellation. Once either
    // changes the appointment, an old reminder cannot pass this delivery check.
    await client.query(
      "SELECT reference FROM appointments WHERE workspace_id=$1 AND reference=$2 FOR UPDATE",
      [job.workspace_id, job.reference],
    );
    const { rows } = await client.query(
      `SELECT n.*,a.email_mode,a.notification_email,
         (a.revision=n.revision AND (s.starts_at=n.visit_at AND medbook_current_notice(n.kind,a.status,s.starts_at,a.request_deadline))) AS current,
         first_attempt_at<now()-interval '23 hours' AS retry_window_closed
       FROM appointment_notifications n JOIN appointments a USING(workspace_id,reference)
       JOIN schedule_slots s ON s.id=a.slot_id
       WHERE n.id=$1 AND n.status IN ('sending','accepted') FOR UPDATE OF n`,
      [job.id],
    );
    const notice = rows[0];
    if (notice) {
      let outcome;
      if (!notice.provider_id && !notice.current)
        outcome = { status: "suppressed" };
      else if (notice.channel === "in_app") outcome = { status: "delivered" };
      else if (!notice.provider_id && notice.retry_window_closed)
        outcome = { status: "failed" };
      else {
        try {
          outcome = await emailOutcome(notice, env, fetcher);
          if (notice.provider_id && outcome.status === "accepted" && notice.retry_window_closed) outcome = { status: "failed" };
        } catch {
          // Accepted messages are polled only. An uncertain send reuses its key
          // inside the provider's 24-hour idempotency window.
          outcome = {
            status: notice.provider_id
              ? (notice.retry_window_closed ? "failed" : "accepted")
              : notice.attempts >= 5
                ? "failed"
                : "scheduled",
          };
        }
      }
      await client.query(
        `UPDATE appointment_notifications SET status=$2,provider_id=COALESCE(provider_id,$3),
           updated_at=CASE WHEN status IS DISTINCT FROM $2 THEN clock_timestamp() ELSE updated_at END,
           next_attempt_at=now()+CASE WHEN $4::boolean AND $2='accepted' THEN interval '23 hours'
             ELSE make_interval(secs=>least(1800,30*attempts)) END WHERE id=$1`,
        [notice.id, outcome.status, outcome.providerId ?? null, Boolean(receiptKey(env))],
      );
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
  return true;
}

/**
 * @param {import("pg").Pool} pool
 * @param {{env?: NodeJS.ProcessEnv, fetcher?: typeof fetch, workspace?: string | null}} [options]
 */
/** @param {import("pg").Pool} pool @param {{env?:NodeJS.ProcessEnv,fetcher?:typeof fetch,workspace?:string|null}} [options] */
export async function runBookingJobs(
  pool,
  { env = process.env, fetcher = fetch, workspace = null } = {},
) {
  await pool.query("SELECT medbook_expire_holds($1)", [workspace]);
  await pool.query("SELECT medbook_roll_calendars($1)", [workspace]);
  if (env.MEDBOOK_LOCAL_PREVIEW === "1")
    await pool.query("SELECT medbook_settle_simulator($1,'admin',NULL,NULL)", [
      workspace,
    ]);
  if (env.MEDBOOK_WAITLIST === "1") await pool.query("SELECT medbook_refresh_waitlists($1,NULL)", [workspace]);
  for (let count = 0; count < 40; count++) {
    if (!(await processNotice(pool, env, fetcher, workspace))) break;
  }
  await runMobileDeliveries(pool,env,fetcher,workspace);
}

export function startBookingWorker(url, env = process.env) {
  if (!url) throw new Error("The booking worker needs DATABASE_URL.");
  const pool = new pg.Pool({ connectionString: url, max: 2 });
  const controller = new AbortController();
  const done = (async () => {
    try {
      while (!controller.signal.aborted) {
        try {
          await runBookingJobs(pool, { env });
        } catch {
          console.error(
            "Booking worker could not finish a cycle. It will retry.",
          );
        }
        await delay(10_000, undefined, { signal: controller.signal }).catch(
          () => {},
        );
      }
    } finally {
      await pool.end();
    }
  })();
  return async () => {
    controller.abort();
    await done;
  };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const stop = startBookingWorker(process.env.MEDBOOK_WORKER_DATABASE_URL);
  process.once("SIGTERM", stop);
  process.once("SIGINT", stop);
}
