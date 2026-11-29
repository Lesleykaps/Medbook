import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import type { PoolClient } from "pg";
import { db, transaction } from "./database";
import type { Role } from "./types";

export const tokenDigest = (value: string) =>
  createHash("sha256").update(value).digest("hex");
const tokenPattern = /^[0-9a-f]{64}$/;
const dummyCredential = "scrypt-v1$" + "00".repeat(16) + "$" + "00".repeat(32);
let hashesInFlight = 0;

export class AccessBusy extends Error {}

async function passwordKey(password: string, salt: string) {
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

async function newSession(client: PoolClient, login: Login) {
  const token = randomBytes(32).toString("hex");
  await client.query(
    "INSERT INTO sessions(token_hash,workspace_id,account_id,expires_at) VALUES ($1,$2,$3,now()+interval '14 days')",
    [tokenDigest(token), login.workspace_id, login.account_id],
  );
  return { token, role: login.role };
}

const loginQuery = `
  SELECT l.workspace_id,l.account_id,l.password_hash,a.role,
         l.failed_attempts>=8 AND l.attempt_window>now()-interval '15 minutes' AS locked
  FROM pilot_logins l JOIN accounts a ON (a.workspace_id,a.id)=(l.workspace_id,l.account_id)
  JOIN workspaces w ON w.id=l.workspace_id AND NOT w.demo`;

export function validNewPassword(value: string) {
  return value.length >= 15 && value.length <= 128;
}

export async function activateAccount(invite: string, password: string) {
  if (!tokenPattern.test(invite) || !validNewPassword(password)) return null;
  return transaction(async (client) => {
    const { rows } = await client.query<Login>(
      loginQuery +
        " WHERE l.invite_hash=$1 AND l.invite_expires_at>clock_timestamp() FOR UPDATE OF l",
      [tokenDigest(invite)],
    );
    const login = rows[0];
    if (!login) return null;
    const salt = randomBytes(16).toString("hex");
    const key = await passwordKey(password, salt);
    await client.query(
      `UPDATE pilot_logins SET password_hash=$3,invite_hash=NULL,invite_expires_at=NULL,
         failed_attempts=0,attempt_window=NULL WHERE workspace_id=$1 AND account_id=$2`,
      [
        login.workspace_id,
        login.account_id,
        "scrypt-v1$" + salt + "$" + key.toString("hex"),
      ],
    );
    await client.query(
      "DELETE FROM sessions WHERE workspace_id=$1 AND account_id=$2",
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
      loginQuery + " WHERE l.email=$1 FOR UPDATE OF l",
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
