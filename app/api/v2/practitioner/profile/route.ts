import { NextRequest, NextResponse } from "next/server";
import { ZodError } from "zod";
import { asPractitioner, saveProfile } from "@/lib/v2/practitioner";

export const runtime = "nodejs";
export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  let allowed = false;
  try {
    const url = new URL(origin || "");
    allowed = url.host === request.headers.get("host") &&
      (url.protocol === "https:" || (url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname)));
  } catch { /* Invalid origin. */ }
  if (!allowed || !request.headers.get("content-type")?.startsWith("application/x-www-form-urlencoded"))
    return new Response(null, { status: 403 });
  const token = request.cookies.get("medbook_v2_session")?.value;
  if (!token) return new Response(null, { status: 401 });
  const form = await request.formData();
  const value = (key: string) => typeof form.get(key) === "string" ? String(form.get(key)) : "";
  try {
    const saved = await asPractitioner(token, c => saveProfile(c, {
      publicName: value("publicName"), title: value("title"), biography: value("biography"),
      qualifications: value("qualifications"), languages: value("languages"),
    }));
    if (!saved) return new Response(null, { status: 403 });
    return NextResponse.redirect(new URL("/v2/onboarding?saved=1", origin!), { status: 303 });
  } catch (error) {
    if (error instanceof ZodError)
      return NextResponse.redirect(new URL("/v2/onboarding?error=invalid", origin!), { status: 303 });
    return new Response("Profile service is temporarily unavailable.", { status: 503 });
  }
}
