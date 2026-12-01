import { readStaffMfa, needsStaffChallenge } from "@/lib/booking/staff-mfa";
import { withClinicSession } from "@/lib/booking/clinic-database";
import { after, NextRequest, NextResponse } from "next/server";
import {
  AccessBusy,
  activateAccount,
  endSession,
  signInAccount,
  resetAccountPassword,
  validNewPassword,
} from "@/lib/booking/identity";
import {
  cookieName,
  accessOrigin,
  localPreview,
  sessionCookieOptions,
  patientDestination,
  receptionDestination,
  practiceDestination,
} from "@/lib/booking/session";
import {
  deliverIdentityLink,
  identityMailMode,
  verifyPatientEmail,
} from "@/lib/booking/identity-mail";
import { actorFor } from "@/lib/booking/store";
import { providerWorkspace } from "@/lib/onboarding/navigation";
import { roleHome } from "@/lib/booking/types";
import { selectPatientClinic } from "@/lib/booking/patient-clinics";
import {
  publicationMode,
  publicBookingChoice,
} from "@/lib/discovery/publications";

function back(path: string) {
  return new NextResponse(null, {
    status: 303,
    headers: { Location: path, "Cache-Control": "private, no-store" },
  });
}

export async function POST(request: NextRequest) {
  const host = request.headers.get("host");
  const origin = accessOrigin(host, request.headers.get("origin"));
  if (!origin) return new NextResponse(null, { status: 403 });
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
    response.headers.set("Clear-Site-Data", '"cache"');
    return response;
  }
  const target = patientDestination(field("next") || "/patient");
  if (mode === "join-clinic" || mode === "switch-clinic") {
    const choice = publicBookingChoice(field("next"));
    if (
      mode === "join-clinic" &&
      (!choice || process.env.MEDBOOK_PATIENT_SIGNUP !== "1")
    )
      return back("/find-care");
    const session = await selectPatientClinic(
      request.cookies.get(cookieName)?.value,
      mode === "join-clinic"
        ? { booking: field("next"), mode: publicationMode(localPreview(host)) }
        : { workspace: field("workspace") },
    );
    if (!session)
      return back(
        mode === "join-clinic" && choice
          ? choice.path + "?clinic=unavailable"
          : "/appointments?clinic=unavailable",
      );
    const response = back(session.next);
    response.cookies.set(
      cookieName,
      session.token,
      sessionCookieOptions(origin),
    );
    return response;
  }
  if (mode === "recover") {
    const email = field("email").trim().slice(0, 254);
    if (identityMailMode(host))
      after(async () => {
        try {
          await deliverIdentityLink("reset", email, host, target);
        } catch {
          console.error("MedBook account email delivery failed.");
        }
      });
    return back("/access/recover?sent=1&next=" + encodeURIComponent(target));
  }
  if (mode === "verify-contact") {
    const actor = await actorFor(request.cookies.get(cookieName)?.value);
    const ok = await verifyPatientEmail(actor, field("code"));
    const suffix = "?next=" + encodeURIComponent(target);
    if (!ok) return back("/account/verify" + suffix + "&error=1");
    return back(actor ? target : "/access" + suffix + "&verified=1");
  }
  if (mode === "reset") {
    const suffix = "?next=" + encodeURIComponent(target);
    if (!validNewPassword(field("password")))
      return back("/access/reset" + suffix + "&error=length");
    try {
      if (await resetAccountPassword(field("code"), field("password"))) {
        const response = back("/access" + suffix + "&reset=1");
        response.cookies.delete(cookieName);
        return response;
      }
    } catch (error) {
      if (!(error instanceof AccessBusy)) throw error;
    }
    return back("/access/reset" + suffix + "&error=link");
  }
  if (mode !== "login" && mode !== "activate")
    return new NextResponse(null, { status: 400 });
  const errorPath =
    (mode === "activate" ? "/access/activate" : "/access") +
    "?next=" +
    encodeURIComponent(
      practiceDestination(field("next")) ??
        receptionDestination(field("next")) ??
        target,
    ) +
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
    const staffDestination =
      practiceDestination(field("next")) ??
      (session.role === "receptionist"
        ? receptionDestination(field("next"))
        : null);
    let destination =
      session.role === "patient"
        ? target
        : (staffDestination ?? roleHome[session.role]);
    if (session.role === "admin" && !staffDestination) {
      const actor = await actorFor(session.token);
      if (actor) destination = await withClinicSession(session.token, () => providerWorkspace(actor));
    }
    if (session.role!=="patient" && needsStaffChallenge(await readStaffMfa(session.token))) destination="/access/security?next="+encodeURIComponent(destination);
    const response = back(destination);
    response.cookies.set(
      cookieName,
      session.token,
      sessionCookieOptions(origin),
    );
    return response;
  } catch (error) {
    if (error instanceof AccessBusy) return back(errorPath + "busy");
    throw error;
  }
}
