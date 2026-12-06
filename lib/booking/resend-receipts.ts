import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import type { Pool } from "pg";
import { receiptKey, receiptTag, validReceiptSignature } from "./delivery-signature.mjs";
import { matchesPilotInbox, resendPilotInbox } from "./email.mjs";

const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const event = z.object({
  type: z.string(),
  created_at: z.iso.datetime({ offset: true }),
  data: z.object({ email_id: z.string().regex(uuid), to: z.tuple([z.string().max(254)]), tags: z.record(z.string(), z.string()).optional() }),
});
const finalFailures = new Set(["email.bounced", "email.failed", "email.suppressed", "email.complained"]);
const maxBody = 32768;

async function boundedBody(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const part = await reader.read();
    if (part.done) return Buffer.concat(chunks, total);
    total += part.value.byteLength;
    if (total > maxBody) {
      void reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(part.value);
  }
}

export async function resendBookingReceipt(
  request: Request,
  env: NodeJS.ProcessEnv,
  getPool: () => Pick<Pool, "connect">,
) {
  const reply = (status: number) => new Response(null, { status, headers: { "Cache-Control": "no-store" } });
  const key = receiptKey(env);
  const testing = env.MEDBOOK_EMAIL_MODE === "resend-test";
  const inbox = testing ? resendPilotInbox(env) : null;
  if (!key || (testing ? !inbox : env.MEDBOOK_EMAIL_MODE !== "resend")) return reply(404);
  try {
    const bytes = await boundedBody(request);
    if (!bytes) return reply(413);
    if (!validReceiptSignature(key, request.headers, bytes)) return reply(401);
    let body: unknown;
    try { body = JSON.parse(bytes.toString("utf8")); }
    catch { return reply(400); }
    const parsed = event.safeParse(body);
    if (!parsed.success) return reply(200);
    const { type, created_at: occurred, data } = parsed.data;
    const status = type === "email.delivered" ? "delivered" : finalFailures.has(type) ? "failed" : null;
    const tag = data.tags?.medbook_notice ?? "";
    const id = tag.slice(0, 36);
    if (!status || !uuid.test(id) || !/^[a-f0-9-]{36}_[a-f0-9]{64}$/i.test(tag) ||
      !timingSafeEqual(Buffer.from(tag), Buffer.from(receiptTag(key, id))) ||
      (inbox && !matchesPilotInbox(data.to[0], inbox))) return reply(200);
    if (Date.parse(occurred) > Date.now() + 300_000) return reply(400);

    const c = await getPool().connect();
    try {
      await c.query("BEGIN");
      const { rows: [notice] } = await c.query(
        "SELECT provider_id,status FROM appointment_notifications WHERE id=$1 AND channel='email' FOR UPDATE",
        [id],
      );
      if (notice && !notice.provider_id && ["sending", "scheduled"].includes(notice.status)) {
        // The provider can report before the worker commits its acceptance.
        await c.query("ROLLBACK");
        return reply(503);
      }
      if (notice?.provider_id === data.email_id) {
        await c.query(
          `UPDATE appointment_notifications SET status=$2, delivery_event_at=$3, updated_at=clock_timestamp()
           WHERE id=$1 AND status IN ('accepted','delivered','failed') AND
             (delivery_event_at IS NULL OR delivery_event_at < $3 OR
               (delivery_event_at = $3 AND status='delivered' AND $2='failed'))`,
          [id, status, occurred],
        );
      }
      await c.query("COMMIT");
      return reply(200);
    } catch (error) {
      await c.query("ROLLBACK");
      throw error;
    } finally {
      c.release();
    }
  } catch {
    console.error("Booking email receipt could not be processed.");
    return reply(503);
  }
}
