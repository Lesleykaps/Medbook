"use server";
import { cookies, headers } from "next/headers";
import { after } from "next/server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import {
  cookieName,
  requirePatientPage,
  requireRole,
  patientDestination,
} from "@/lib/booking/session";
import {
  preferencesFor,
  savePreferences,
  endOtherSessions,
  submitDataRequest,
  advanceDataRequest,
} from "@/lib/booking/patient-account";
import {
  deliverIdentityLink,
  verifyPatientEmail,
} from "@/lib/booking/identity-mail";
import { BookingError } from "@/lib/booking/operations";
import { patientPhone, type RequestKind } from "@/lib/booking/patient-fields";
export async function updatePreferences(
  previous: { message: string; phoneError?: string },
  form: FormData,
) {
  const actor = await requirePatientPage("/account");
  const phone = String(form.get("phone") ?? "");
  if (patientPhone(phone) === null)
    return {
      message: "Check your phone number.",
      phoneError:
        "Use a local number such as 0771234567 or its +263 equivalent.",
    };
  try {
    await savePreferences(actor, {
      phone,
      language: String(form.get("language") ?? ""),
      email: form.get("email") === "on",
      revision: Number(form.get("revision")),
    });
  } catch (e) {
    if (e instanceof BookingError) return { message: e.message };
    throw e;
  }
  revalidatePath("/", "layout");
  return { message: "Preferences saved." };
}
export async function signOutOtherSessions() {
  const actor = await requirePatientPage("/account");
  const token = (await cookies()).get(cookieName)?.value;
  if (token) await endOtherSessions(actor, token);
  redirect("/account?sessions=ended");
}
export async function createPrivacyRequest(form: FormData) {
  const actor = await requirePatientPage("/account/privacy");
  await submitDataRequest(actor, String(form.get("kind")) as RequestKind);
  revalidatePath("/account/privacy");
  revalidatePath("/admin/data-requests");
  redirect("/account/privacy?received=1");
}
export async function processPrivacyRequest(form: FormData) {
  const actor = await requireRole("admin");
  try {
    await advanceDataRequest(
      actor,
      String(form.get("id")),
      String(form.get("state")),
      { action:String(form.get("action")||""), reason:String(form.get("reason")||""), reviewOn:String(form.get("reviewOn")||""), outcome:String(form.get("outcome")||""), revision:Number(form.get("revision")) },
    );
  } catch (e) {
    if (e instanceof BookingError) redirect("/admin/data-requests?changed=1");
    throw e;
  }
  revalidatePath("/admin/data-requests");
  revalidatePath("/account/privacy");
  redirect("/admin/data-requests");
}
export async function requestVerification(form: FormData) {
  const next = patientDestination(String(form.get("next") || "/account"));
  const path = "/account/verify?next=" + encodeURIComponent(next);
  const actor = await requirePatientPage(path);
  const prefs = await preferencesFor(actor);
  const host = (await headers()).get("host");
  if (prefs.verified) redirect(next);
  if (prefs.email)
    after(async () => {
      try {
        await deliverIdentityLink("verify", prefs.email!, host, next, actor);
      } catch {
        console.error("MedBook verification email delivery failed.");
      }
    });
  redirect(path + "&sent=1");
}
export async function confirmVerification(form: FormData) {
  const next = patientDestination(String(form.get("next") || "/account"));
  const path = "/account/verify?next=" + encodeURIComponent(next);
  const actor = await requirePatientPage(path);
  if (!(await verifyPatientEmail(actor, String(form.get("code") ?? ""))))
    redirect(path + "&error=1");
  revalidatePath("/", "layout");
  redirect(next);
}
