import { pathToFileURL } from "node:url";
import { createHash } from "node:crypto";

/**
 * Runs outside the web deployment. Its own send-only credential can signal
 * an alert even if the worker, database or web process is unreachable.
 * @param {{origin:string, secret:string, alertTo:string, from:string, sendKey:string, fetcher?:typeof fetch, now?:number}} config
 */
export async function checkBookingWorker({ origin, secret, alertTo, from, sendKey, fetcher = fetch, now = Date.now() }) {
  const recipient = alertTo?.trim().toLowerCase();
  if (origin !== "https://medbookzw.vercel.app" || !secret || secret.length < 32 ||
      !recipient || recipient.length > 254 || !/^[^\s@<>,;]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(recipient) || !from || /[\r\n]/.test(from) || !sendKey)
    throw new Error("Worker monitor settings are incomplete or invalid.");

  let issue = "unreachable";
  try {
    const health = await fetcher(origin + "/api/jobs/health", {
      headers: { Authorization: "Bearer " + secret },
      redirect: "error", signal: AbortSignal.timeout(12000),
    });
    if (health.status === 200 || health.status === 503) {
      const status = (await health.json())?.status;
      if (health.status === 200 && status === "healthy") return { status };
      if (status === "degraded") issue = "degraded";
    } else {
      issue = "unexpected_response";
    }
  } catch {
    // A failed request is itself an incident; the independent sender still runs.
  }
  const subject = "MedBook: booking worker needs attention";
  const bucket = Math.floor(now / (30 * 60 * 1000));
  const key = createHash("sha256").update(origin + "/" + recipient + "/" + bucket).digest("hex");
  const result = await fetcher("https://api.resend.com/emails", {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(12000),
    headers: { Authorization: "Bearer " + sendKey, "Content-Type": "application/json", "Idempotency-Key": "medbook/operator-worker/" + key },
    body: JSON.stringify({
      from, to:[recipient], subject,
      text: "The MedBook notification monitor detected overdue work, repeated failures, or an unreachable service. Check private worker logs and the reception fallback. No patient details are included.",
    }),
  });
  if (!result.ok) throw new Error("Worker monitor could not send an operator alert.");
  return { status: issue };
}

async function main() {
  try {
    const env=process.env;
    const result = await checkBookingWorker({
      origin: env.MEDBOOK_MONITOR_ORIGIN ?? "",
      secret: env.MEDBOOK_WORKER_MONITOR_SECRET ?? "",
      alertTo: env.MEDBOOK_MONITOR_ALERT_TO ?? "",
      from: env.MEDBOOK_MONITOR_ALERT_FROM ?? "",
      sendKey: env.MEDBOOK_MONITOR_RESEND_KEY ?? "",
    });
    console.log("Worker monitor:",result.status);
    if (result.status !== "healthy") process.exitCode = 1;
  } catch {
    console.error("Worker monitor could not complete or deliver an alert. Check private settings.");
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) void main();
