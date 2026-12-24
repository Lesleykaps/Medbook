import { NextRequest, NextResponse } from "next/server";
import { ZodError } from "zod";
import { addAvailability, asPractitioner, ownProfile } from "@/lib/v2/practitioner";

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
    const saved = await asPractitioner(token, async c => {
      if (!await ownProfile(c)) return null;
      return addAvailability(c, {
        weekday: field("weekday"), startsLocal: field("startsLocal"), endsLocal: field("endsLocal"),
      });
    });
    if (saved === null) return new Response(null, { status: 403 });
    return NextResponse.redirect(new URL(saved ? "/v2/onboarding?availability=1" : "/v2/onboarding?error=exists", request.headers.get("origin")!), { status: 303 });
  } catch (error) {
    if (error instanceof ZodError)
      return NextResponse.redirect(new URL("/v2/onboarding?error=invalid", request.headers.get("origin")!), { status: 303 });
    return new Response("Availability draft is temporarily unavailable.", { status: 503 });
  }
}
