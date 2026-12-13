import { NextRequest, NextResponse } from "next/server";
import { ZodError } from "zod";
import { addService, asPractitioner } from "@/lib/v2/practitioner";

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
    const saved = await asPractitioner(token, c => addService(c, {
      name: field("name"), description: field("description"), durationMinutes: field("durationMinutes"),
      feeMajor: field("feeMajor"), currency: field("currency") as "USD" | "ZWL",
    }));
    if (!saved) return new Response(null, { status: 403 });
    return NextResponse.redirect(new URL("/v2/onboarding?service=1", request.headers.get("origin")!), { status: 303 });
  } catch (error) {
    if (error instanceof ZodError)
      return NextResponse.redirect(new URL("/v2/onboarding?error=invalid", request.headers.get("origin")!), { status: 303 });
    return new Response("Service draft is temporarily unavailable.", { status: 503 });
  }
}
