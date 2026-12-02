"use server";
import { cookies, headers } from "next/headers";
import { after } from "next/server";
import { redirect } from "next/navigation";
import { AccessBusy } from "@/lib/booking/identity";
import { BookingError } from "@/lib/booking/operations";
import {
  accessOrigin,
  cookieName,
  localPreview,
  sessionActor,
  sessionCookieOptions,
} from "@/lib/booking/session";
import {
  claimPatientSignup,
  beginGuestBooking,
  patientSignupMail,
  registrationEmail,
  sendPatientSignup,
} from "@/lib/booking/patient-registration";
import {
  publicationMode,
  publicBookingChoice,
} from "@/lib/discovery/publications";

export type RegistrationState = { error?: string; sent?: boolean };
export type GuestBookingState = { error?: string };
async function registrationContext() {
  const h = await headers();
  const host = h.get("host");
  const origin = accessOrigin(host, h.get("origin"));
  const mail = patientSignupMail(host);
  const mode = publicationMode(localPreview(host));
  if (!origin || !mail || mode === "off" || (await sessionActor())) return null;
  return { mail, mode, origin };
}
async function guestBookingContext() {
  const h = await headers();
  const host = h.get("host");
  const origin = accessOrigin(host, h.get("origin"));
  const mode = publicationMode(localPreview(host));
  if (!origin || mode === "off" || (await sessionActor())) return null;
  return { mode, origin };
}
const unavailable = {
  error:
    "Registration is unavailable in this session. Return to your booking to continue.",
};

export async function requestPatientLink(
  _: RegistrationState,
  form: FormData,
): Promise<RegistrationState> {
  const context = await registrationContext();
  const choice = publicBookingChoice(String(form.get("next") ?? ""));
  if (!context || !choice) return unavailable;
  const email = String(form.get("email") ?? "")
    .trim()
    .toLowerCase();
  if (!registrationEmail.safeParse(email).success)
    return { error: "Enter a valid email address." };
  if (context.mail.mode === "preview" && !email.endsWith("@example.test"))
    return {
      error:
        "Use a fictional address ending in @example.test for this local review.",
    };
  after(async () => {
    try {
      await sendPatientSignup(email, choice.path, context.mode, context.mail);
    } catch {
      console.error(
        "MedBook patient verification email could not be delivered.",
      );
    }
  });
  return { sent: true };
}

export async function completePatientRegistration(
  _: RegistrationState,
  form: FormData,
): Promise<RegistrationState> {
  const context = await registrationContext();
  if (!context) return unavailable;
  let session;
  try {
    session = await claimPatientSignup(
      String(form.get("code") ?? "").trim(),
      String(form.get("name") ?? ""),
      String(form.get("password") ?? ""),
      context.mode,
    );
  } catch (error) {
    if (error instanceof AccessBusy)
      return { error: "Registration is busy. Try again in a moment." };
    if (error instanceof BookingError) return { error: error.message };
    throw error;
  }
  if (!session)
    return {
      error:
        "This link is no longer available. Return to the doctor’s booking page for a new link, or sign in if you created a password.",
    };
  (await cookies()).set(
    cookieName,
    session.token,
    sessionCookieOptions(context.origin),
  );
  redirect(session.next);
}

export async function startGuestBooking(
  _: GuestBookingState,
  form: FormData,
): Promise<GuestBookingState> {
  const context = await guestBookingContext();
  if (!context) return { error: "Booking is unavailable. Return to the doctor profile and try again." };
  const next = String(form.get("next") ?? "");
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const session = await beginGuestBooking(
    {
      next,
      name: String(form.get("name") ?? ""),
      email,
      phone: String(form.get("phone") ?? ""),
      password: String(form.get("password") ?? ""),
    },
    context.mode,
  );
  if (!session)
    return {
      error:
        "Enter your name and a valid email or Zimbabwe WhatsApp number. If this email already has a password, sign in to continue.",
    };
  (await cookies()).set(
    cookieName,
    session.token,
    sessionCookieOptions(context.origin),
  );
  redirect(session.next);
}
