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
import { patientPhone } from "./patient-fields";

export const patientSignupMail = (host: string | null) =>
  process.env.MEDBOOK_PATIENT_SIGNUP === "1" ? identityMailMode(host) : null;
export const registrationEmail = z.email().max(254);
const patientName = z
  .string()
  .trim()
  .min(2)
  .max(100)
  .regex(/^[^\p{Cc}\p{Cf}]+$/u);

export type GuestBookingInput = {
  next: string;
  name: string;
  email: string;
  phone: string;
  password?: string;
};

export async function beginGuestBooking(
  input: GuestBookingInput,
  mode: PublicationMode,
) {
  const choice = publicBookingChoice(input.next);
  const name = patientName.safeParse(input.name);
  const email = input.email.trim().toLowerCase();
  const phone = patientPhone(input.phone);
  const password = input.password ?? "";
  if (!choice || !name.success || (!email && !phone) || (password && !email)) return null;
  if (email && !registrationEmail.safeParse(email).success) return null;
  if (phone === null || (password && !validNewPassword(password))) return null;
  return transaction(async (c) => {
    const target = await resolvePublicBooking(mode, choice.clinic, choice.slug, c);
    if (!target) return null;
    const loginEmail = email || `guest-${randomUUID()}@guest.medbook.invalid`;
    const {
      rows: [existing],
    } = await c.query<{
      workspace_id: string;
      account_id: string;
      password_hash: string | null;
      role: string;
    }>(
      `SELECT l.workspace_id,l.account_id,l.password_hash,a.role FROM pilot_logins l
       JOIN accounts a ON (a.workspace_id,a.id)=(l.workspace_id,l.account_id)
       WHERE l.email=$1 AND a.disabled_at IS NULL FOR UPDATE OF l`,
      [loginEmail],
    );
    if (existing?.role !== undefined && (existing.role !== "patient" || existing.password_hash))
      return null;
    const loginWorkspace = existing?.workspace_id ?? target.workspace_id;
    const loginAccount = existing?.account_id ?? randomUUID();
    let account = loginAccount;
    if (!existing) {
      await c.query(
        "INSERT INTO accounts(workspace_id,id,role,name) VALUES($1,$2,'patient',$3)",
        [target.workspace_id, account, name.data],
      );
      await c.query(
        "INSERT INTO pilot_logins(workspace_id,account_id,email,password_hash,email_verified_at) VALUES($1,$2,$3,$4,NULL)",
        [loginWorkspace, loginAccount, loginEmail, password ? await encodePassword(password) : null],
      );
      await c.query(
        "INSERT INTO patient_clinic_memberships(login_workspace,login_account,workspace_id,account_id,entry_clinic_id,review_fixture) VALUES($1,$2,$1,$2,$3,$4)",
        [loginWorkspace, loginAccount, target.clinic_id, mode === "review"],
      );
    } else {
      const {
        rows: [membership],
      } = await c.query<{ account_id: string }>(
        `SELECT account_id FROM patient_login_scope
         WHERE login_workspace=$1 AND login_account=$2 AND workspace_id=$3`,
        [loginWorkspace, loginAccount, target.workspace_id],
      );
      account = membership?.account_id ?? randomUUID();
      if (!membership) {
        await c.query(
          "INSERT INTO accounts(workspace_id,id,role,name) VALUES($1,$2,'patient',$3)",
          [target.workspace_id, account, name.data],
        );
        await c.query(
          "INSERT INTO patient_clinic_memberships(login_workspace,login_account,workspace_id,account_id,entry_clinic_id,review_fixture) VALUES($1,$2,$3,$4,$5,$6)",
          [loginWorkspace, loginAccount, target.workspace_id, account, target.clinic_id, mode === "review"],
        );
      }
      if (password) {
        await c.query(
          "UPDATE pilot_logins SET password_hash=$3 WHERE workspace_id=$1 AND account_id=$2 AND password_hash IS NULL",
          [loginWorkspace, loginAccount, await encodePassword(password)],
        );
      }
    }
    if (phone) {
      await c.query(
        `INSERT INTO patient_preferences(workspace_id,account_id,phone) VALUES($1,$2,$3)
         ON CONFLICT(workspace_id,account_id) DO UPDATE SET phone=excluded.phone,revision=patient_preferences.revision+1`,
        [target.workspace_id, account, phone],
      );
    }
    const session = await newSession(c, {
      workspace_id: target.workspace_id,
      account_id: account,
      role: "patient",
    });
    return { token: session.token, next: choice.path };
  });
}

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
       SELECT $1,$2,$3,$4,$5,$6,$7,$8,now()+interval '30 minutes' WHERE NOT EXISTS(
         SELECT FROM pilot_logins l JOIN accounts a ON (a.workspace_id,a.id)=(l.workspace_id,l.account_id)
         WHERE l.email=$2 AND (a.role<>'patient' OR l.password_hash IS NOT NULL OR l.invite_hash IS NOT NULL OR a.disabled_at IS NOT NULL)
       )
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
  if (password && !validNewPassword(password))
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
      const credential = password ? await encodePassword(password) : null;
      const {
        rows: [login],
      } = await c.query<{
        workspace_id: string;
        account_id: string;
        role: string;
        password_hash: string | null;
      }>(
        `SELECT l.workspace_id,l.account_id,l.password_hash,a.role FROM pilot_logins l
         JOIN accounts a ON (a.workspace_id,a.id)=(l.workspace_id,l.account_id)
         WHERE l.email=$1 AND a.disabled_at IS NULL FOR UPDATE OF l`,
        [link.email],
      );
      let account: string;
      if (login) {
        if (login.role !== "patient" || login.password_hash) return null;
        const {
          rows: [membership],
        } = await c.query<{ account_id: string }>(
          `SELECT account_id FROM patient_login_scope
           WHERE login_workspace=$1 AND login_account=$2 AND workspace_id=$3`,
          [login.workspace_id, login.account_id, target.workspace_id],
        );
        account = membership?.account_id ?? randomUUID();
        if (!membership) {
          await c.query(
            "INSERT INTO accounts(workspace_id,id,role,name) VALUES($1,$2,'patient',$3)",
            [target.workspace_id, account, validName.data],
          );
          await c.query(
            "INSERT INTO patient_clinic_memberships(login_workspace,login_account,workspace_id,account_id,entry_clinic_id,review_fixture) VALUES($1,$2,$3,$4,$5,$6)",
            [
              login.workspace_id,
              login.account_id,
              target.workspace_id,
              account,
              target.clinic_id,
              mode === "review",
            ],
          );
        } else {
          await c.query(
            "UPDATE accounts SET name=$3 WHERE workspace_id=$1 AND id=$2",
            [target.workspace_id, account, validName.data],
          );
        }
        if (credential)
          await c.query(
            "UPDATE pilot_logins SET password_hash=$3 WHERE workspace_id=$1 AND account_id=$2 AND password_hash IS NULL",
            [login.workspace_id, login.account_id, credential],
          );
      } else {
        account = randomUUID();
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
      }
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
