import { NextRequest, NextResponse } from "next/server";
import { sessionUser } from "@/lib/v2/auth";
import { authTransaction } from "@/lib/v2/runtime";
export const runtime = "nodejs";
export async function POST(request: NextRequest) {
  let sameOrigin = false;
  try { const origin = new URL(request.headers.get("origin") || ""); sameOrigin = origin.host === request.headers.get("host") &&
    (origin.protocol === "https:" || (origin.protocol === "http:" && ["localhost","127.0.0.1"].includes(origin.hostname))); }
  catch { /* invalid */ }
  if (!sameOrigin || !request.headers.get("content-type")?.startsWith("application/x-www-form-urlencoded")) return new Response(null,{status:403});
  const token = request.cookies.get("medbook_v2_session")?.value;
  if (!token) return new Response(null,{status:401});
  const form = await request.formData();
  const enabled = form.get("emailBookingUpdates") === "on";
  try { const role = await authTransaction(async c => {
    const user = await sessionUser(c,token);
    if (!user || (!user.patient && !user.practitioner)) return null;
    await c.query(`INSERT INTO medbook_v2.notification_preferences(user_id,email_booking_updates) VALUES($1,$2)
      ON CONFLICT(user_id) DO UPDATE SET email_booking_updates=$2,updated_at=now()`,[user.id,enabled]);
    return user.practitioner ? "pro" : "patient";
  });
    if (!role) return new Response(null,{status:403});
    return NextResponse.redirect(new URL(`/v2/${role}/settings?saved=1`,request.headers.get("origin")!),{status:303});
  } catch { return new Response("Settings unavailable",{status:503}); }
}
