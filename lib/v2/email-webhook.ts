import { createHmac, timingSafeEqual } from "node:crypto";
import type { Pool } from "pg";

const statuses = new Map([
  ["email.delivered","delivered"],["email.delivery_delayed","delayed"],
  ["email.bounced","bounced"],["email.suppressed","suppressed"],
  ["email.failed","failed"],["email.complained","complained"],
]);
export function verifyResendWebhook(body: string, headers: Headers, now = Date.now()) {
  const secret = process.env.RESEND_WEBHOOK_SECRET;
  const id = headers.get("svix-id");
  const stamp = headers.get("svix-timestamp");
  const signatures = headers.get("svix-signature");
  if (!secret?.startsWith("whsec_") || !/^[A-Za-z0-9+/=]+$/.test(secret.slice(6)) ||
    !id || id.length>200 || !stamp || !/^\d{10}$/.test(stamp) || !signatures ||
    Math.abs(now-Number(stamp)*1000)>300_000) throw new Error("Invalid email webhook signature");
  const key = Buffer.from(secret.slice(6),"base64");
  if (key.length<16) throw new Error("Invalid email webhook secret");
  const expected = createHmac("sha256",key).update(`${id}.${stamp}.${body}`).digest();
  const valid = signatures.split(" ").some(value => {
    if (!value.startsWith("v1,")) return false;
    const candidate = Buffer.from(value.slice(3),"base64");
    return candidate.length===expected.length && timingSafeEqual(candidate,expected);
  });
  if (!valid) throw new Error("Invalid email webhook signature");
  const event = JSON.parse(body) as {type?:string;created_at?:string;data?:{email_id?:string}};
  const status = statuses.get(event.type || "");
  const occurredAt = new Date(event.created_at || "");
  if (!status || typeof event.data?.email_id !== "string" || event.data.email_id.length>200 ||
    Number.isNaN(occurredAt.getTime())) return null;
  return {id,providerId:event.data.email_id,status,occurredAt};
}

export async function recordDeliveryEvent(pool: Pool, event: NonNullable<ReturnType<typeof verifyResendWebhook>>) {
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    await c.query(`INSERT INTO medbook_v2.email_delivery_events(webhook_id,provider_id,delivery_status,occurred_at)
      VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING`,[event.id,event.providerId,event.status,event.occurredAt]);
    await c.query(`UPDATE medbook_v2.email_outbox SET delivery_status=$2,delivery_event_at=$3
      WHERE provider_id=$1 AND (delivery_event_at IS NULL OR delivery_event_at<=$3)`,
      [event.providerId,event.status,event.occurredAt]);
    await c.query("COMMIT");
  } catch (error) { await c.query("ROLLBACK"); throw error; }
  finally { c.release(); }
}
