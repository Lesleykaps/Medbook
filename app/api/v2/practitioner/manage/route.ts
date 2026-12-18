import { NextRequest, NextResponse } from "next/server";
import { ZodError } from "zod";
import { addException, asPractitioner, editAvailability, editService, removeException, saveLocation, saveSettings, saveSpecialty, setLocationActive, setServiceActive } from "@/lib/v2/practitioner";

export const runtime = "nodejs";
export async function POST(request: NextRequest) {
  let sameOrigin = false;
  try {
    const origin = new URL(request.headers.get("origin") || "");
    sameOrigin = origin.host === request.headers.get("host") &&
      (origin.protocol === "https:" || (origin.protocol === "http:" && ["localhost", "127.0.0.1"].includes(origin.hostname)));
  } catch { /* Invalid origin. */ }
  if (!sameOrigin || !request.headers.get("content-type")?.startsWith("application/x-www-form-urlencoded"))
    return new Response(null, { status: 403 });
  const token = request.cookies.get("medbook_v2_session")?.value;
  if (!token) return new Response(null, { status: 401 });
  const form = await request.formData();
  const field = (key: string) => typeof form.get(key) === "string" ? String(form.get(key)) : "";
  try {
    let saved = false;
    if (field("action") === "settings")
      saved = await asPractitioner(token, c => saveSettings(c, {
        professionId: field("professionId"), bookingNoticeHours: field("bookingNoticeHours"),
        cancellationNoticeHours: field("cancellationNoticeHours"), acceptsNewPatients: field("acceptsNewPatients") === "on",
        confirmationMode: field("confirmationMode") as "instant" | "review", reviewWindowHours: field("reviewWindowHours"),
      }));
    else if (field("action") === "location-save")
      saved = await asPractitioner(token, c => saveLocation(c, { label: field("label"), city: field("city"), address: field("address") },field("id") || undefined));
    else if (field("action") === "location-active")
      saved = await asPractitioner(token, c => setLocationActive(c, field("id"), field("active") === "true"));
    else if (field("action") === "service-active")
      saved = await asPractitioner(token, c => setServiceActive(c, field("id"), field("active") === "true"));
    else if (field("action") === "specialty")
      saved = await asPractitioner(token, c => saveSpecialty(c, field("id"), field("selected") === "true"));
    else if (field("action") === "service-edit")
      saved = await asPractitioner(token, c => editService(c, field("id"), {
        name: field("name"), description: field("description"), durationMinutes: field("durationMinutes"),
        feeMajor: field("feeMajor"), currency: field("currency") as "USD" | "ZWL",
      }));
    else if (field("action") === "availability-edit")
      saved = await asPractitioner(token, c => editAvailability(c, field("id"), {
        weekday: field("weekday"), startsLocal: field("startsLocal"), endsLocal: field("endsLocal"),
      }));
    else if (field("action") === "exception-add")
      saved = await asPractitioner(token, c => addException(c, { startsLocal: field("startsLocal"), endsLocal: field("endsLocal") }));
    else if (field("action") === "exception-remove")
      saved = await asPractitioner(token, c => removeException(c, field("id")));
    else return new Response(null, { status: 400 });
    if (!saved) return new Response(null, { status: 403 });
    return NextResponse.redirect(new URL("/v2/onboarding?saved=1", request.headers.get("origin")!), { status: 303 });
  } catch (error) {
    if (error instanceof ZodError)
      return NextResponse.redirect(new URL("/v2/onboarding?error=invalid", request.headers.get("origin")!), { status: 303 });
    return new Response("Settings service is temporarily unavailable.", { status: 503 });
  }
}
