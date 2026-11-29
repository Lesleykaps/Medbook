import { NextRequest, NextResponse } from "next/server";
import {
  AccessBusy,
  activateAccount,
  endSession,
  signInAccount,
  validNewPassword,
} from "@/lib/booking/identity";
import {
  cookieName,
  loopbackHost,
  patientDestination,
} from "@/lib/booking/session";
import { roleHome } from "@/lib/booking/types";

function back(path: string) {
  return new NextResponse(null, {
    status: 303,
    headers: { Location: path, "Cache-Control": "private, no-store" },
  });
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  let sameOrigin = false;
  if (origin && host) {
    try {
      const source = new URL(origin);
      sameOrigin =
        source.host === host &&
        (source.protocol === "https:" ||
          (source.protocol === "http:" && loopbackHost(host)));
    } catch {
      /* An invalid origin cannot submit a sign-in form. */
    }
  }
  if (!sameOrigin) return new NextResponse(null, { status: 403 });
  if (
    request.headers.get("content-type")?.split(";")[0] !==
    "application/x-www-form-urlencoded"
  )
    return new NextResponse(null, { status: 415 });
  if (Number(request.headers.get("content-length")) > 8192)
    return new NextResponse(null, { status: 413 });
  const form = await request.formData();
  const field = (name: string) => String(form.get(name) ?? "");
  const mode = field("mode");
  if (mode === "logout") {
    await endSession(request.cookies.get(cookieName)?.value);
    const response = back("/access");
    response.cookies.delete(cookieName);
    return response;
  }
  if (mode !== "login" && mode !== "activate")
    return new NextResponse(null, { status: 400 });
  const target = patientDestination(field("next"));
  const errorPath =
    (mode === "activate" ? "/access/activate" : "/access") +
    "?next=" +
    encodeURIComponent(target) +
    "&error=";
  const password = field("password");
  if (mode === "activate" && !validNewPassword(password))
    return back(errorPath + "length");
  try {
    const session =
      mode === "activate"
        ? await activateAccount(field("invite").trim(), password)
        : await signInAccount(field("email"), password);
    if (!session)
      return back(errorPath + (mode === "login" ? "credentials" : "invite"));
    const response = back(
      session.role === "patient" ? target : roleHome[session.role],
    );
    response.cookies.set(cookieName, session.token, {
      path: "/",
      httpOnly: true,
      sameSite: "lax",
      secure: !loopbackHost(host) || origin!.startsWith("https:"),
      maxAge: 14 * 86400,
    });
    return response;
  } catch (error) {
    if (error instanceof AccessBusy) return back(errorPath + "busy");
    throw error;
  }
}
