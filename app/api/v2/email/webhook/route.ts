import { NextRequest } from "next/server";
import { mailerPool } from "@/lib/v2/email-outbox";
import { recordDeliveryEvent, verifyResendWebhook } from "@/lib/v2/email-webhook";

export const runtime = "nodejs";
export async function POST(request: NextRequest) {
  if (!process.env.RESEND_WEBHOOK_SECRET || !process.env.MEDBOOK_V2_MAILER_DATABASE_URL)
    return new Response(null,{status:503});
  if (Number(request.headers.get("content-length") || 0)>64_000)
    return new Response(null,{status:413});
  const body = await request.text();
  if (Buffer.byteLength(body)>64_000) return new Response(null,{status:413});
  let event: ReturnType<typeof verifyResendWebhook>;
  try { event = verifyResendWebhook(body,request.headers); }
  catch { return new Response(null,{status:400}); }
  if (!event) return new Response(null,{status:204});
  try { await recordDeliveryEvent(mailerPool(),event); return new Response(null,{status:204}); }
  catch { return new Response(null,{status:503}); }
}
