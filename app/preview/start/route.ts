import { NextRequest, NextResponse } from "next/server";
import { actorFor, newPreview } from "@/lib/booking/store";
import {
  cookieName,
  localPreview,
  patientDestination,
} from "@/lib/booking/session";
import { roleHome } from "@/lib/booking/types";
export async function GET(request: NextRequest) {
  if (!localPreview(request.headers.get("host")))
    return new NextResponse("Local preview is disabled.", { status: 403 });
  const token = request.cookies.get(cookieName)?.value;
  const existing = await actorFor(token);
  const response = NextResponse.redirect(
    new URL(
      existing && existing.role !== "patient"
        ? roleHome[existing.role]
        : patientDestination(request.nextUrl.searchParams.get("next")),
      request.url,
    ),
  );
  response.headers.set("Cache-Control", "private, no-store");
  if (!existing)
    response.cookies.set(cookieName, await newPreview(), {
      httpOnly: true,
      sameSite: "lax",
      secure: request.nextUrl.protocol === "https:",
      path: "/",
      maxAge: 14 * 86400,
    });
  return response;
}
