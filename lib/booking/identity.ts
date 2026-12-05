import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import type { PoolClient } from "pg";
import { db, transaction } from "./service-database";
import type { Role } from "./types";

export const tokenDigest = (value: string) =>
  createHash("sha256").update(value).digest("hex");
const tokenPattern = /^[0-9a-f]{64}$/;
const dummyCredential = "scrypt-v1$" + "00".repeat(16) + "$" + "00".repeat(32);
let hashesInFlight = 0;

export class AccessBusy extends Error {}

export async function passwordKey(password: string, salt: string) {
  // Bound per-process memory, including requests for unknown identities.
  if (hashesInFlight >= 4) throw new AccessBusy();
  hashesInFlight++;
  try {
    return await new Promise<Buffer>((resolve, reject) => {
      scrypt(
        password,
        Buffer.from(salt, "hex"),
        32,
        { N: 32768, r: 8, p: 3, maxmem: 48 * 1024 * 1024 },
        (error, key) => (error ? reject(error) : resolve(key)),
      );
    });
  } finally {
    hashesInFlight--;
  }
}

type Login = {
  workspace_id: string;
  account_id: string;
  role: Role;
  password_hash: string | null;
  locked: boolean;
};

export async function newSession(client: PoolClient, login: Pick<Login, "workspace_id" | "account_id" | "role">) {
  const token = randomBytes(32).toString("hex");
  await client.query(
    "INSERT INTO sessions(token_hash,workspace_id,account_id,expires_at) VALUES ($1,$2,$3,now()+interval '14 days')",
    [tokenDigest(token), login.workspace_id, login.account_id],
  );
  return { token, role: login.role };
}

async function revokeLoginSessions(c: PoolClient, workspace: string, account: string) {
  await c.query(
    `DELETE FROM sessions s WHERE (s.workspace_id,s.account_id)=($1,$2) OR EXISTS (
       SELECT FROM patient_clinic_memberships m WHERE (m.login_workspace,m.login_account)=($1,$2)
       AND (m.workspace_id,m.account_id)=(s.workspace_id,s.account_id))`,
    [workspace, account],
  );
}

const loginQuery = `
  SELECT l.workspace_id,l.account_id,l.password_hash,a.role,
         l.failed_attempts>=8 AND l.attempt_window>now()-interval '15 minutes' AS locked
  FROM pilot_logins l JOIN accounts a ON (a.workspace_id,a.id)=(l.workspace_id,l.account_id)
  JOIN workspaces w ON w.id=l.workspace_id AND NOT w.demo AND a.disabled_at IS NULL`;

export function validNewPassword(value: string) {
  return value.length >= 15 && value.length <= 128;
}

export async function encodePassword(password: string) {
  if (!validNewPassword(password)) throw new Error("Choose a password of 15 to 128 characters.");
  const salt = randomBytes(16).toString("hex");
  const key = await passwordKey(password, salt);
  return "scrypt-v1$" + salt + "$" + key.toString("hex");
}

export async function activateAccount(invite: string, password: string) {
  if (!tokenPattern.test(invite) || !validNewPassword(password)) return null;
  return transaction(async (client) => {
    const digest = tokenDigest(invite);
    // A practitioner can activate at the expiry boundary while another manager
    // is allocating that seat. Validate the live code again after this lock.
    await client.query(
      `SELECT w.id FROM workspaces w JOIN pilot_logins l ON l.workspace_id=w.id
       JOIN accounts a ON (a.workspace_id,a.id)=(l.workspace_id,l.account_id)
       WHERE l.invite_hash=$1 AND a.role='doctor' AND a.disabled_at IS NULL FOR UPDATE OF w`,
      [digest],
    );
    const { rows } = await client.query<Login>(
      loginQuery +
        " WHERE l.invite_hash=$1 AND l.invite_expires_at>clock_timestamp() FOR UPDATE OF l",
      [digest],
    );
    const login = rows[0];
    if (!login) return null;
    const credential = await encodePassword(password);
    await client.query(
      `UPDATE pilot_logins SET password_hash=$3,invite_hash=NULL,invite_expires_at=NULL,
         failed_attempts=0,attempt_window=NULL WHERE workspace_id=$1 AND account_id=$2`,
      [
        login.workspace_id,
        login.account_id,
        credential,
      ],
    );
    await revokeLoginSessions(client, login.workspace_id, login.account_id);
    await client.query(
      "UPDATE patient_identity_links SET used_at=now() WHERE workspace_id=$1 AND account_id=$2 AND used_at IS NULL",
      [login.workspace_id, login.account_id],
    );
    return newSession(client, login);
  });
}

export async function signInAccount(email: string, password: string) {
  const normalized = email.trim().toLowerCase();
  if (
    !normalized ||
    normalized.length > 254 ||
    !password ||
    password.length > 128
  )
    return null;
  return transaction(async (client) => {
    const { rows } = await client.query<Login>(
      loginQuery + ` WHERE l.email=$1 AND (a.role<>'patient' OR l.email_verified_at IS NOT NULL OR NOT EXISTS (
        SELECT 1 FROM patient_clinic_memberships m
        WHERE (m.login_workspace,m.login_account)=(l.workspace_id,l.account_id)
      )) FOR UPDATE OF l`,
      [normalized],
    );
    const login = rows[0];
    const credential = login?.password_hash ?? dummyCredential;
    if (login?.locked) return null;
    const [, salt, expected] = credential.split("$");
    const key = await passwordKey(password, salt);
    const matches = timingSafeEqual(key, Buffer.from(expected, "hex"));
    if (!login?.password_hash) return null;
    if (!matches) {
      await client.query(
        `UPDATE pilot_logins SET failed_attempts=CASE WHEN attempt_window>now()-interval '15 minutes'
             THEN failed_attempts+1 ELSE 1 END,
           attempt_window=CASE WHEN attempt_window>now()-interval '15 minutes' THEN attempt_window ELSE now() END
         WHERE workspace_id=$1 AND account_id=$2`,
        [login.workspace_id, login.account_id],
      );
      return null;
    }
    await client.query(
      "UPDATE pilot_logins SET failed_attempts=0,attempt_window=NULL WHERE workspace_id=$1 AND account_id=$2",
      [login.workspace_id, login.account_id],
    );
    return newSession(client, login);
  });
}

export async function endSession(token?: string) {
  if (token && tokenPattern.test(token))
    await db().query("DELETE FROM sessions WHERE token_hash=$1", [
      tokenDigest(token),
    ]);
}

// Both issuance and consumption check the current role, ownership and verified contact.
export const recoveryEligible = `(a.role='patient' OR (a.role='admin' AND l.email_verified_at IS NOT NULL AND EXISTS(
  SELECT FROM provider_onboarding n JOIN practice_owners o USING(workspace_id)
  WHERE (o.workspace_id,o.account_id)=(a.workspace_id,a.id))))`;

export async function resetAccountPassword(code: string, password: string) {
  if (!tokenPattern.test(code) || !validNewPassword(password)) return false;
  return transaction(async (client) => {
    const {
      rows: [login],
    } = await client.query(
      `SELECT l.workspace_id,l.account_id FROM patient_identity_links k JOIN pilot_logins l USING(workspace_id,account_id)
   JOIN accounts a ON (a.workspace_id,a.id)=(l.workspace_id,l.account_id)
   WHERE k.digest=$1 AND k.purpose='reset' AND k.email=l.email AND ${recoveryEligible} AND a.disabled_at IS NULL AND l.password_hash IS NOT NULL
   AND k.used_at IS NULL AND k.expires_at>clock_timestamp() FOR UPDATE OF l`,
      [tokenDigest(code)],
    );
    if (!login) return false;
    const used = await client.query(
      "UPDATE patient_identity_links SET used_at=now() WHERE digest=$1 AND used_at IS NULL AND expires_at>clock_timestamp()",
      [tokenDigest(code)],
    );
    if (!used.rowCount) return false;
    const credential = await encodePassword(password);
    const args = [login.workspace_id, login.account_id];
    await client.query(
      "UPDATE pilot_logins SET password_hash=$3,email_verified_at=COALESCE(email_verified_at,now()),invite_hash=NULL,invite_expires_at=NULL,failed_attempts=0,attempt_window=NULL WHERE workspace_id=$1 AND account_id=$2",
      [...args, credential],
    );
    await client.query(
      "UPDATE patient_identity_links SET used_at=now() WHERE workspace_id=$1 AND account_id=$2 AND used_at IS NULL",
      args,
    );
    await revokeLoginSessions(client, login.workspace_id, login.account_id);
    return true;
  });
}
