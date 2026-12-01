"use server";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { AccessBusy } from "@/lib/booking/identity";
import { cookieName, loopbackHost, sessionActor } from "@/lib/booking/session";
import { BookingError } from "@/lib/booking/operations";
import {
  providerSignupMail,
  sendProviderLink,
  claimProviderSignup,
} from "@/lib/onboarding/signup";

async function permittedMail() {
  const h = await headers(),
    host = h.get("host");
  const mail = providerSignupMail(host);
  if (!mail || !host || (await sessionActor())) return null;
  try {
    const origin = new URL(h.get("origin") ?? "");
    if (
      origin.host === host &&
      (origin.protocol === "https:" ||
        (origin.protocol === "http:" && loopbackHost(host)))
    )
      return { mail, secure: origin.protocol === "https:" };
  } catch {}
  return null;
}
export type SignupState = { error?: string; sent?: boolean };
export async function requestSignup(
  _: SignupState,
  form: FormData,
): Promise<SignupState> {
  const allowed = await permittedMail();
  if (!allowed)
    return {
      error:
        "Signup is unavailable in this session. Check whether you are already signed in.",
    };
  const email = String(form.get("email") ?? "")
    .trim()
    .toLowerCase();
  if (!z.email().max(254).safeParse(email).success)
    return { error: "Enter a valid email address." };
  if (allowed.mail.mode === "preview" && !email.endsWith("@example.test"))
    return {
      error:
        "Use a fictional address ending in @example.test in this local review.",
    };
  try {
    await sendProviderLink(email, allowed.mail);
  } catch {
    console.error(
      "MedBook provider verification email could not be delivered.",
    );
  }
  return { sent: true };
}
export async function completeSignup(
  _: SignupState,
  form: FormData,
): Promise<SignupState> {
  const allowed = await permittedMail();
  if (!allowed)
    return {
      error:
        "Signup is unavailable in this session. Check whether you are already signed in.",
    };
  let token: string;
  try {
    const session = await claimProviderSignup(
      String(form.get("code") ?? ""),
      String(form.get("name") ?? ""),
      String(form.get("password") ?? ""),
      form.get("trial") === "yes",
    );
    if (!session)
      return {
        error:
          "This link has expired or has already been used. Request a new link or sign in to resume.",
      };
    token = session.token;
  } catch (e) {
    if (e instanceof BookingError) return { error: e.message };
    if (e instanceof AccessBusy)
      return { error: "Signup is busy. Wait a moment and try again." };
    throw e;
  }
  (await cookies()).set(cookieName, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: allowed.secure,
    path: "/",
    maxAge: 14 * 86400,
  });
  redirect("/practice/onboarding");
}
