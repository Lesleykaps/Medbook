import { NextRequest, NextResponse } from "next/server";
import { ZodError } from "zod";
import { authTransaction, deliverGuestBookingLink } from "@/lib/v2/runtime";
import { BookingError, changeBooking, createBooking, redeemGuestChallenge, requestGuestRecovery } from "@/lib/v2/booking";

export const runtime = "nodejs";
const actions = new Set(["create","recover","redeem","cancel","reschedule","accept","decline","complete","no_show"]);
const field = (form: FormData, key: string) => typeof form.get(key) === "string" ? String(form.get(key)) : "";
function go(request: NextRequest, pathname: string) {
  const submittedOrigin = request.headers.get("origin");
  return NextResponse.redirect(new URL(pathname, submittedOrigin && submittedOrigin !== "null" ? submittedOrigin : request.url),{ status: 303 });
}
export async function POST(request: NextRequest, context: { params: Promise<{ action: string }> }) {
  const { action } = await context.params;
  if (!actions.has(action)) return new Response(null,{ status: 404 });
  let sameOrigin = false;
  try { const origin = new URL(request.headers.get("origin") || "");
    sameOrigin = origin.host === request.headers.get("host") &&
      (origin.protocol === "https:" || (origin.protocol === "http:" && ["localhost","127.0.0.1"].includes(origin.hostname)));
  } catch { /* malformed origin */ }
  // Email clients can open the single-use guest link in an opaque browsing context.
  // Only token redemption accepts Origin: null; all other booking writes require same origin.
  const opaqueGuestRedemption = action === "redeem" && request.headers.get("origin") === "null";
  if ((!sameOrigin && !opaqueGuestRedemption) || !request.headers.get("content-type")?.startsWith("application/x-www-form-urlencoded")) {
    return new Response(null,{ status: 403 });
  }
  const form = await request.formData();
  const session = request.cookies.get("medbook_v2_session")?.value;
  const guest = request.cookies.get("medbook_v2_guest")?.value;
  try {
    if (action === "create") {
      const result = await authTransaction(c => createBooking(c,{
        slug: field(form,"slug"), serviceId: field(form,"serviceId"), startsAt: field(form,"startsAt"),
        idempotencyKey: field(form,"idempotencyKey"), guestName: field(form,"guestName") || undefined,
        guestEmail: field(form,"guestEmail") || undefined, guestPhone: field(form,"guestPhone") || undefined,
      },field(form,"bookAsGuest") === "1" ? undefined : session));
      if (result.guestToken && result.guestEmail) {
        let delivery = "sent";
        try { await deliverGuestBookingLink(result.guestEmail,result.guestToken,request.headers.get("origin")!); }
        catch (error) { console.error("V2 guest access delivery failed",error); delivery = "failed"; }
        return go(request,`/v2/guest/check-email?reference=${encodeURIComponent(result.appointment.reference)}&status=${result.appointment.status}&delivery=${delivery}`);
      }
      return go(request,`/v2/patient/appointments/${encodeURIComponent(result.appointment.reference)}`);
    }
    if (action === "recover") {
      const result = await authTransaction(c => requestGuestRecovery(c,field(form,"reference"),field(form,"email")));
      if (result) {
        try { await deliverGuestBookingLink(result.email,result.token,request.headers.get("origin")!); }
        catch (error) { console.error("V2 guest recovery delivery failed",error); return go(request,"/v2/guest/recover?sent=failed"); }
      }
      return go(request,"/v2/guest/recover?sent=1");
    }
    if (action === "redeem") {
      const token = await authTransaction(c => redeemGuestChallenge(c,field(form,"token")));
      const response = go(request,"/v2/guest/booking");
      const secure = new URL(request.url).protocol === "https:";
      response.cookies.set("medbook_v2_guest",token,{ httpOnly: true, sameSite: "lax", secure,
        path: "/", maxAge: 7*86400 });
      // Earlier guest cookies were scoped to /v2 and never reached /api/v2/booking.
      response.headers.append("Set-Cookie",`medbook_v2_guest=; Path=/v2; Max-Age=0; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`);
      response.headers.set("Cache-Control","no-store");
      return response;
    }
    const reference = field(form,"reference");
    const status = await authTransaction(c => changeBooking(c,reference,action as "cancel" | "reschedule" | "accept" | "decline" | "complete" | "no_show",
      session,guest,field(form,"startsAt") || undefined));
    const path = field(form,"guestManage") === "1" ? "/v2/guest/booking" : field(form,"practitionerManage") === "1" || action === "accept" || action === "decline" || action === "complete" || action === "no_show"
      ? `/v2/pro/appointments/${encodeURIComponent(reference)}` : `/v2/patient/appointments/${encodeURIComponent(reference)}`;
    return go(request,`${path}?updated=${encodeURIComponent(status)}`);
  } catch (error) {
    if (error instanceof BookingError || error instanceof ZodError) {
      const code = error instanceof BookingError ? error.code : "invalid";
      if (action === "redeem") return go(request,`/v2/guest/access?error=${code}`);
      if (action === "recover") return go(request,"/v2/guest/recover?sent=1");
      if (action === "create") return go(request,`/v2/book/${encodeURIComponent(field(form,"slug"))}?error=${code}`);
      const path = field(form,"guestManage") === "1" ? "/v2/guest/booking" : `/v2/${field(form,"practitionerManage") === "1" || ["accept","decline","complete","no_show"].includes(action) ? "pro" : "patient"}/appointments/${encodeURIComponent(field(form,"reference"))}`;
      return go(request,`${path}?error=${code}`);
    }
    return new Response("Booking service is temporarily unavailable.",{ status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
