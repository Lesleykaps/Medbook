import { randomBytes } from "node:crypto";
import { mkdir, writeFile, rename } from "node:fs/promises";
import path from "node:path";
import type { PoolClient } from "pg";
import { transaction } from "./service-database";
import { tokenDigest, recoveryEligible } from "./identity";
import type { Actor } from "./types";
type Purpose = "verify" | "reset";
export function identityMailMode(host: string | null) {
  const origin = process.env.MEDBOOK_ACCOUNT_ORIGIN;
  if (
    process.env.MEDBOOK_ACCOUNT_MAIL === "preview" &&
    !process.env.VERCEL &&
    process.env.MEDBOOK_LOCAL_PREVIEW === "1" &&
    /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host ?? "")
  )
    return { mode: "preview" as const, origin: "http://" + host };
  if (
    process.env.MEDBOOK_ACCOUNT_MAIL === "resend" &&
    origin &&
    process.env.RESEND_API_KEY &&
    process.env.MEDBOOK_EMAIL_FROM
  ) {
    try {
      const url = new URL(origin);
      if (url.protocol === "https:" && url.origin === origin)
        return { mode: "resend" as const, origin };
    } catch {}
  }
  return null;
}
export async function allowIdentityRequest(c: PoolClient, bucket: string, limit: number) {
  const { rows } = await c.query(
    `INSERT INTO patient_identity_rate VALUES($1,now(),1) ON CONFLICT(bucket) DO UPDATE SET
 attempts=CASE WHEN patient_identity_rate.window_start<=now()-interval '15 minutes' THEN 1 ELSE patient_identity_rate.attempts+1 END,
 window_start=CASE WHEN patient_identity_rate.window_start<=now()-interval '15 minutes' THEN now() ELSE patient_identity_rate.window_start END RETURNING attempts`,
    [bucket],
  );
  return rows[0].attempts <= limit;
}
export function issueIdentityLink(
  purpose: Purpose,
  input: string,
  actor?: Actor,
) {
  const email = input.trim().toLowerCase();
  if (
    !email ||
    email.length > 254 ||
    (purpose === "verify" && actor?.role !== "patient")
  )
    return null;
  return transaction(async (client) => {
    if (!(await allowIdentityRequest(client, purpose + "/total", 300))) return null;
    await client.query(
      "DELETE FROM patient_identity_rate WHERE window_start<now()-interval '1 day'",
    );
    if (!(await allowIdentityRequest(client, purpose + "/" + tokenDigest(email), 5)))
      return null;
    const {
      rows: [account],
    } = await client.query(
      `SELECT l.email,l.workspace_id,l.account_id FROM pilot_logins l JOIN accounts a ON (l.workspace_id,l.account_id)=(a.workspace_id,a.id)
  WHERE l.email=$1 AND a.disabled_at IS NULL AND l.password_hash IS NOT NULL AND (($2='reset' AND ${recoveryEligible}) OR
    ($2='verify' AND a.role='patient' AND l.workspace_id=$3 AND l.account_id=$4 AND l.email_verified_at IS NULL)) FOR UPDATE OF l`,
      [email, purpose, actor?.workspace ?? null, actor?.account ?? null],
    );
    if (!account) return null;
    const recent = await client.query(
      "SELECT 1 FROM patient_identity_links WHERE workspace_id=$1 AND account_id=$2 AND purpose=$3 AND issued_at>now()-interval '1 minute' AND used_at IS NULL",
      [account.workspace_id, account.account_id, purpose],
    );
    if (recent.rowCount) return null;
    const code = randomBytes(32).toString("hex");
    await client.query(
      "DELETE FROM patient_identity_links WHERE expires_at<now()-interval '1 day'",
    );
    await client.query(
      "INSERT INTO patient_identity_links(digest,workspace_id,account_id,email,purpose,expires_at) VALUES($1,$2,$3,$4,$5,now()+interval '30 minutes')",
      [
        tokenDigest(code),
        account.workspace_id,
        account.account_id,
        email,
        purpose,
      ],
    );
    return { code, email };
  });
}
export async function verifyPatientEmail(actor: Actor | null, code: string) {
  if ((actor && actor.role !== "patient") || !/^[a-f0-9]{64}$/.test(code))
    return false;
  return transaction(async (client) => {
    const digest = tokenDigest(code);
    const {
      rows: [account],
    } = await client.query(
      `SELECT l.workspace_id,l.account_id FROM pilot_logins l JOIN patient_identity_links k USING(workspace_id,account_id)
    WHERE k.digest=$1 AND k.purpose='verify' AND k.email=l.email AND ($2::uuid IS NULL OR (l.workspace_id=$2 AND l.account_id=$3))
    AND k.used_at IS NULL AND k.expires_at>clock_timestamp() FOR UPDATE OF l`,
      [digest, actor?.workspace ?? null, actor?.account ?? null],
    );
    if (!account) return false;
    const used = await client.query(
      "UPDATE patient_identity_links SET used_at=now() WHERE digest=$1 AND used_at IS NULL AND expires_at>clock_timestamp()",
      [digest],
    );
    if (!used.rowCount) return false;
    await client.query(
      "UPDATE pilot_logins SET email_verified_at=COALESCE(email_verified_at,now()) WHERE workspace_id=$1 AND account_id=$2",
      [account.workspace_id, account.account_id],
    );
    return true;
  });
}

export async function deliverIdentityLink(
  purpose: Purpose,
  email: string,
  host: string | null,
  next: string,
  actor?: Actor,
) {
  const mail = identityMailMode(host);
  if (!mail) return;
  if (mail.mode === "preview" && !email.toLowerCase().endsWith("@example.test"))
    return;
  const issued = await issueIdentityLink(purpose, email, actor);
  if (!issued) return;
  const url = new URL(
    purpose === "reset" ? "/access/reset" : "/account/verify",
    mail.origin,
  );
  url.searchParams.set("next", next);
  url.hash = "code=" + issued.code;
  const subject =
    purpose === "reset"
      ? "Reset your MedBook password"
      : "Verify your MedBook email";
  await sendIdentityMessage(mail, purpose, issued, url, subject);
}

export async function sendIdentityMessage(
  mail: NonNullable<ReturnType<typeof identityMailMode>>,
  purpose: Purpose | "provider-signup" | "patient-signup" | "guest-booking-recovery",
  issued: { email: string; code: string },
  url: URL,
  subject: string,
) {
  if (mail.mode === "preview") {
    const folder = path.resolve(process.env.MEDBOOK_ACCOUNT_PREVIEW_DIR || ".medbook/design-review/account-mail");
    await mkdir(folder, { recursive: true, mode: 0o700 });
    const file = path.join(
        folder,
        purpose + "-" + tokenDigest(issued.email).slice(0, 20) + ".json",
      ),
      temp = file + "." + randomBytes(5).toString("hex");
    await writeFile(
      temp,
      JSON.stringify({ to: issued.email, subject, link: url.href }, null, 2),
      { mode: 0o600, flag: "wx" },
    );
    await rename(temp, file);
    return;
  }
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(6000),
    headers: {
      Authorization: "Bearer " + process.env.RESEND_API_KEY,
      "Content-Type": "application/json",
      "Idempotency-Key": "medbook/account/" + tokenDigest(issued.code),
    },
    body: JSON.stringify({
      from: process.env.MEDBOOK_EMAIL_FROM,
      to: [issued.email],
      subject,
      text:
        subject +
        " using this single-use link. It expires in 30 minutes.\n\n" +
        url.href +
        "\n\nIf you did not request this, you can ignore this email.",
    }),
  });
  if (!response.ok) throw new Error("Account email delivery is unavailable.");
}
