import { randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import { transaction } from "../booking/service-database";
import {
  encodePassword,
  newSession,
  tokenDigest,
  validNewPassword,
} from "../booking/identity";
import {
  allowIdentityRequest,
  identityMailMode,
  sendIdentityMessage,
} from "../booking/identity-mail";
import { BookingError } from "../booking/operations";
import type { Actor } from "../booking/types";
import { startSubscription } from "../billing/subscriptions";
import { audit } from "../practice/access";

export const providerSignupMail = (host: string | null) =>
  process.env.MEDBOOK_PROVIDER_SIGNUP === "1" ? identityMailMode(host) : null;
const workEmail = z.email().max(254);
const named = z
  .string()
  .trim()
  .min(2)
  .max(100)
  .regex(/^[^\p{Cc}\p{Cf}]+$/u);
export async function issueProviderLink(input: string) {
  const email = input.trim().toLowerCase();
  if (!workEmail.safeParse(email).success) return null;
  return transaction(async (c) => {
    if (!(await allowIdentityRequest(c, "provider-signup/total", 120)))
      return null;
    await c.query(
      "DELETE FROM patient_identity_rate WHERE window_start<now()-interval '1 day'",
    );
    if (
      !(await allowIdentityRequest(
        c,
        "provider-signup/" + tokenDigest(email),
        5,
      ))
    )
      return null;
    await c.query("DELETE FROM provider_signup_links WHERE expires_at<=now()");
    const code = randomBytes(32).toString("hex");
    const result = await c.query(
      `INSERT INTO provider_signup_links(email,digest,expires_at)
       SELECT $1,$2,now()+interval '30 minutes' WHERE NOT EXISTS(SELECT FROM pilot_logins WHERE email=$1)
       ON CONFLICT(email) DO UPDATE SET digest=excluded.digest,issued_at=now(),expires_at=excluded.expires_at
       WHERE provider_signup_links.issued_at<=now()-interval '1 minute'`,
      [email, tokenDigest(code)],
    );
    return result.rowCount ? { email, code } : null;
  });
}
export async function sendProviderLink(
  input: string,
  mail: NonNullable<ReturnType<typeof identityMailMode>>,
) {
  if (
    mail.mode === "preview" &&
    !input.trim().toLowerCase().endsWith("@example.test")
  )
    return;
  const issued = await issueProviderLink(input);
  if (!issued) return;
  const url = new URL("/for-providers/signup/verify", mail.origin);
  url.hash = "code=" + issued.code;
  await sendIdentityMessage(
    mail,
    "provider-signup",
    issued,
    url,
    "Verify your email to set up MedBook Pro",
  );
}

export async function claimProviderSignup(
  code: string,
  name: string,
  password: string,
  trial: boolean,
) {
  const ownerName = named.safeParse(name);
  if (!ownerName.success)
    throw new BookingError(
      "Enter your full name, between 2 and 100 characters.",
    );
  if (!validNewPassword(password))
    throw new BookingError("Choose a password of 15 to 128 characters.");
  if (!/^[a-f0-9]{64}$/.test(code)) return null;
  try {
    return await transaction(async (c) => {
      const {
        rows: [link],
      } = await c.query<{ email: string }>(
        "DELETE FROM provider_signup_links WHERE digest=$1 AND expires_at>clock_timestamp() RETURNING email",
        [tokenDigest(code)],
      );
      if (
        !link ||
        (await c.query("SELECT FROM pilot_logins WHERE email=$1", [link.email]))
          .rowCount
      )
        return null;
      const credential = await encodePassword(password);
      const actor: Actor = {
        workspace: randomUUID(),
        account: "owner",
        role: "admin",
        name: ownerName.data,
        demo: false,
      };
      await c.query("INSERT INTO workspaces(id,demo) VALUES($1,false)", [
        actor.workspace,
      ]);
      await c.query(
        "INSERT INTO accounts(workspace_id,id,role,name) VALUES($1,$2,'admin',$3)",
        [actor.workspace, actor.account, actor.name],
      );
      await c.query(
        "INSERT INTO pilot_logins(workspace_id,account_id,email,password_hash,email_verified_at) VALUES($1,$2,$3,$4,clock_timestamp())",
        [actor.workspace, actor.account, link.email, credential],
      );
      await c.query(
        "INSERT INTO practice_owners(workspace_id,account_id) VALUES($1,$2)",
        [actor.workspace, actor.account],
      );
      await c.query(
        "INSERT INTO provider_onboarding(workspace_id) VALUES($1)",
        [actor.workspace],
      );
      await startSubscription(c, actor, actor.name, trial);
      // Only an existing verification officer chosen by the installation may receive this new practice.
      const reviewer =
        process.env.MEDBOOK_PROVIDER_REVIEWER_EMAIL?.trim().toLowerCase();
      if (reviewer) {
        const assigned = await c.query<{ operator_id: string }>(
          `INSERT INTO platform_operator_grants(operator_id,workspace_id,role)
          SELECT o.id,$1,'verification' FROM platform_operators o WHERE o.email=$2 AND o.disabled_at IS NULL
          AND EXISTS(SELECT FROM platform_operator_grants g WHERE g.operator_id=o.id AND g.role='verification') RETURNING operator_id`,
          [actor.workspace, reviewer],
        );
        if (assigned.rowCount)
          await c.query(
            "INSERT INTO platform_audit_events(workspace_id,action,target,outcome,reason) VALUES($1,'onboarding_reviewer_assigned',$2,'allowed','configured_verification_officer')",
            [actor.workspace, assigned.rows[0].operator_id],
          );
      }
      await audit(c, actor, "provider_signup", null, null, "verified_contact");
      return newSession(c, {
        workspace_id: actor.workspace,
        account_id: actor.account,
        role: actor.role,
      });
    });
  } catch (e) {
    // A staff invitation can claim this email between the lookup and the unique insert.
    const conflict = e as { code?: string; constraint?: string };
    if (
      conflict.code === "23505" &&
      conflict.constraint === "pilot_logins_email_key"
    )
      return null;
    throw e;
  }
}
