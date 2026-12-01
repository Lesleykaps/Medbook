import { randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import { transaction } from "./service-database";
import {
  encodePassword,
  newSession,
  tokenDigest,
  validNewPassword,
} from "./identity";
import {
  allowIdentityRequest,
  identityMailMode,
  sendIdentityMessage,
} from "./identity-mail";
import { BookingError } from "./operations";
import {
  publicBookingChoice,
  resolvePublicBooking,
  type PublicationMode,
} from "../discovery/publications";

export const patientSignupMail = (host: string | null) =>
  process.env.MEDBOOK_PATIENT_SIGNUP === "1" ? identityMailMode(host) : null;
export const registrationEmail = z.email().max(254);
const patientName = z
  .string()
  .trim()
  .min(2)
  .max(100)
  .regex(/^[^\p{Cc}\p{Cf}]+$/u);

export async function issuePatientSignup(
  input: string,
  next: string,
  mode: PublicationMode,
) {
  const email = input.trim().toLowerCase();
  const choice = publicBookingChoice(next);
  if (!choice || !registrationEmail.safeParse(email).success) return null;
  return transaction(async (c) => {
    if (!(await allowIdentityRequest(c, "patient-signup/total", 120)))
      return null;
    await c.query(
      "DELETE FROM patient_identity_rate WHERE window_start<now()-interval '1 day'",
    );
    if (
      !(await allowIdentityRequest(
        c,
        "patient-signup/" + tokenDigest(email),
        5,
      ))
    )
      return null;
    const offering = await resolvePublicBooking(
      mode,
      choice.clinic,
      choice.slug,
      c,
    );
    if (!offering) return null;
    await c.query("DELETE FROM patient_signup_links WHERE expires_at<=now()");
    const code = randomBytes(32).toString("hex");
    const result = await c.query(
      `INSERT INTO patient_signup_links(digest,email,workspace_id,clinic_id,doctor_id,visit_type_id,clinic_slug,provider_slug,expires_at)
       SELECT $1,$2,$3,$4,$5,$6,$7,$8,now()+interval '30 minutes' WHERE NOT EXISTS(SELECT FROM pilot_logins WHERE email=$2)
       ON CONFLICT(email,workspace_id,doctor_id) DO UPDATE SET digest=excluded.digest,clinic_id=excluded.clinic_id,
         visit_type_id=excluded.visit_type_id,clinic_slug=excluded.clinic_slug,provider_slug=excluded.provider_slug,
         issued_at=now(),expires_at=excluded.expires_at WHERE patient_signup_links.issued_at<=now()-interval '1 minute'`,
      [
        tokenDigest(code),
        email,
        offering.workspace_id,
        offering.clinic_id,
        offering.doctor_id,
        offering.visit_type_id,
        choice.clinic,
        choice.slug,
      ],
    );
    return result.rowCount ? { email, code } : null;
  });
}

export async function sendPatientSignup(
  email: string,
  next: string,
  mode: PublicationMode,
  mail: NonNullable<ReturnType<typeof identityMailMode>>,
) {
  if (
    mail.mode === "preview" &&
    !email.trim().toLowerCase().endsWith("@example.test")
  )
    return;
  const issued = await issuePatientSignup(email, next, mode);
  if (!issued) return;
  const url = new URL("/access/register/verify", mail.origin);
  url.hash = "code=" + issued.code;
  await sendIdentityMessage(
    mail,
    "patient-signup",
    issued,
    url,
    "Verify your email to continue with MedBook",
  );
}

export async function claimPatientSignup(
  code: string,
  name: string,
  password: string,
  mode: PublicationMode,
) {
  const validName = patientName.safeParse(name);
  if (!validName.success)
    throw new BookingError(
      "Enter your full name, between 2 and 100 characters.",
    );
  if (!validNewPassword(password))
    throw new BookingError("Choose a password of 15 to 128 characters.");
  if (!/^[a-f0-9]{64}$/.test(code) || mode === "off") return null;
  try {
    return await transaction(async (c) => {
      const {
        rows: [link],
      } = await c.query(
        "DELETE FROM patient_signup_links WHERE digest=$1 AND expires_at>clock_timestamp() RETURNING *",
        [tokenDigest(code)],
      );
      if (!link) return null;
      const target = await resolvePublicBooking(
        mode,
        link.clinic_slug,
        link.provider_slug,
        c,
      );
      if (
        !target ||
        target.workspace_id !== link.workspace_id ||
        target.clinic_id !== link.clinic_id ||
        target.doctor_id !== link.doctor_id ||
        target.visit_type_id !== link.visit_type_id
      )
        return null;
      if (
        (await c.query("SELECT FROM pilot_logins WHERE email=$1", [link.email]))
          .rowCount
      )
        return null;
      const credential = await encodePassword(password);
      const account = randomUUID();
      await c.query(
        "INSERT INTO accounts(workspace_id,id,role,name) VALUES($1,$2,'patient',$3)",
        [target.workspace_id, account, validName.data],
      );
      await c.query(
        "INSERT INTO pilot_logins(workspace_id,account_id,email,password_hash,email_verified_at) VALUES($1,$2,$3,$4,clock_timestamp())",
        [target.workspace_id, account, link.email, credential],
      );
      await c.query(
        "INSERT INTO patient_clinic_memberships(login_workspace,login_account,workspace_id,account_id,entry_clinic_id,review_fixture) VALUES($1,$2,$1,$2,$3,$4)",
        [target.workspace_id, account, target.clinic_id, mode === "review"],
      );
      const session = await newSession(c, {
        workspace_id: target.workspace_id,
        account_id: account,
        role: "patient",
      });
      return {
        token: session.token,
        next:
          "/clinics/" + link.clinic_slug + "/" + link.provider_slug + "/book",
      };
    });
  } catch (error) {
    const conflict = error as { code?: string; constraint?: string };
    if (
      conflict.code === "23505" &&
      conflict.constraint === "pilot_logins_email_key"
    )
      return null;
    throw error;
  }
}
