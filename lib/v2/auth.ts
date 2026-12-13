import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import type { PoolClient } from "pg";
import { z } from "zod";

const scrypt = promisify(scryptCallback);
const email = z.email().max(320).transform(value => value.trim().toLowerCase());
const name = z.string().trim().min(2).max(160);
const password = z.string().min(12).max(256);
export const registration = z.object({ email, name, password, phone: z.string().trim().max(40).optional(),
  termsAccepted: z.boolean().refine(Boolean), kind: z.enum(["patient", "practitioner"]) })
  .refine(data => data.kind !== "practitioner" || Boolean(data.phone?.trim()), { path: ["phone"] });
export type Registration = z.input<typeof registration>;
export class AuthError extends Error {
  constructor(public code: "invalid" | "exists" | "unverified" | "expired" | "limited") { super(code); }
}
const hashToken = (token: string) => createHash("sha256").update(token).digest();
const newToken = () => randomBytes(32).toString("base64url");

export async function hashPassword(value: string) {
  password.parse(value);
  const salt = randomBytes(16);
  const key = await scrypt(value, salt, 64) as Buffer;
  return `scrypt:${salt.toString("base64url")}:${key.toString("base64url")}`;
}
export async function verifyPassword(value: string, encoded: string) {
  const [scheme, salt, expected] = encoded.split(":");
  if (scheme !== "scrypt" || !salt || !expected) return false;
  const expectedBytes = Buffer.from(expected, "base64url");
  if (expectedBytes.length !== 64) return false;
  const actual = await scrypt(value, Buffer.from(salt, "base64url"), 64) as Buffer;
  return timingSafeEqual(actual, expectedBytes);
}

async function throttle(c: PoolClient, key: string, limit = 8) {
  const result = await c.query<{ attempts: number }>(
    `INSERT INTO medbook_v2.auth_attempts(key_hash,attempts) VALUES($1,1)
     ON CONFLICT(key_hash) DO UPDATE SET attempts=CASE
       WHEN medbook_v2.auth_attempts.window_start < now()-interval '15 minutes' THEN 1
       ELSE medbook_v2.auth_attempts.attempts+1 END,
       window_start=CASE WHEN medbook_v2.auth_attempts.window_start < now()-interval '15 minutes'
       THEN now() ELSE medbook_v2.auth_attempts.window_start END RETURNING attempts`,
    [hashToken(key)],
  );
  if (result.rows[0].attempts > limit) throw new AuthError("limited");
}

async function challenge(c: PoolClient, userId: string, purpose: "verify_email" | "reset_password") {
  const token = newToken();
  await c.query(
    `INSERT INTO medbook_v2.email_challenges(user_id,purpose,token_hash,expires_at)
     VALUES($1,$2,$3,now()+interval '30 minutes')`,
    [userId, purpose, hashToken(token)],
  );
  return token;
}

export async function register(c: PoolClient, input: Registration) {
  const data = registration.parse(input);
  await throttle(c, `register:${data.email}`, 3);
  const digest = await hashPassword(data.password);
  let id: string;
  const result = await c.query<{ id: string }>(
    "INSERT INTO medbook_v2.users(email,name,phone,password_hash,terms_accepted_at) VALUES($1,$2,$3,$4,now()) ON CONFLICT(email) DO NOTHING RETURNING id",
    [data.email, data.name, data.phone || null, digest],
  );
  if (!result.rowCount) throw new AuthError("exists");
  id = result.rows[0].id;
  if (data.kind === "patient")
    await c.query("INSERT INTO medbook_v2.patient_profiles(user_id) VALUES($1)", [id]);
  else
    await c.query("INSERT INTO medbook_v2.practitioner_workspaces(owner_user_id,slug) VALUES($1,$2)", [id, `pending-${id}`]);
  return { userId: id, email: data.email, verificationToken: await challenge(c, id, "verify_email") };
}

export async function resendVerification(c: PoolClient, address: string) {
  const normalized = email.parse(address);
  await throttle(c, `resend:${normalized}`, 3);
  const result = await c.query<{ id: string; email_verified_at: Date | null }>(
    "SELECT id,email_verified_at FROM medbook_v2.users WHERE email=$1", [normalized]);
  if (!result.rowCount || result.rows[0].email_verified_at) return null;
  return { email: normalized, token: await challenge(c, result.rows[0].id, "verify_email") };
}

export async function verifyEmail(c: PoolClient, token: string) {
  const result = await c.query<{ user_id: string }>(
    `UPDATE medbook_v2.email_challenges SET consumed_at=now()
     WHERE token_hash=$1 AND purpose='verify_email' AND consumed_at IS NULL AND expires_at>now()
     RETURNING user_id`, [hashToken(token)]);
  if (!result.rowCount) throw new AuthError("expired");
  await c.query("UPDATE medbook_v2.users SET email_verified_at=COALESCE(email_verified_at,now()) WHERE id=$1", [result.rows[0].user_id]);
}

export async function signIn(c: PoolClient, address: string, secret: string) {
  const normalized = email.parse(address);
  await throttle(c, `signin:${normalized}`);
  const result = await c.query<{ id: string; password_hash: string; email_verified_at: Date | null; suspended_at: Date | null }>(
    "SELECT id,password_hash,email_verified_at,suspended_at FROM medbook_v2.users WHERE email=$1", [normalized]);
  const user = result.rows[0];
  if (!user || !(await verifyPassword(secret, user.password_hash)) || user.suspended_at) throw new AuthError("invalid");
  if (!user.email_verified_at) throw new AuthError("unverified");
  const token = newToken();
  await c.query("INSERT INTO medbook_v2.sessions(user_id,token_hash,expires_at) VALUES($1,$2,now()+interval '7 days')", [user.id, hashToken(token)]);
  return { userId: user.id, token };
}

export async function beginPasswordReset(c: PoolClient, address: string) {
  const normalized = email.parse(address);
  await throttle(c, `reset:${normalized}`, 3);
  const result = await c.query<{ id: string }>("SELECT id FROM medbook_v2.users WHERE email=$1", [normalized]);
  if (!result.rowCount) return null;
  return { email: normalized, token: await challenge(c, result.rows[0].id, "reset_password") };
}

export async function resetPassword(c: PoolClient, token: string, newPassword: string) {
  const digest = await hashPassword(newPassword);
  const result = await c.query<{ user_id: string }>(
    `UPDATE medbook_v2.email_challenges SET consumed_at=now()
     WHERE token_hash=$1 AND purpose='reset_password' AND consumed_at IS NULL AND expires_at>now()
     RETURNING user_id`, [hashToken(token)]);
  if (!result.rowCount) throw new AuthError("expired");
  await c.query("UPDATE medbook_v2.users SET password_hash=$2 WHERE id=$1", [result.rows[0].user_id, digest]);
  await c.query("UPDATE medbook_v2.sessions SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL", [result.rows[0].user_id]);
}

export async function sessionUser(c: PoolClient, token: string) {
  const result = await c.query<{ id: string; name: string; email: string; patient: boolean; practitioner: boolean; administrator: boolean }>(
    `SELECT u.id,u.name,u.email,(p.user_id IS NOT NULL) AS patient,(w.owner_user_id IS NOT NULL) AS practitioner,
      EXISTS(SELECT 1 FROM medbook_v2.platform_grants g WHERE g.user_id=u.id AND g.permission='verification') AS administrator
     FROM medbook_v2.sessions s JOIN medbook_v2.users u ON u.id=s.user_id
     LEFT JOIN medbook_v2.patient_profiles p ON p.user_id=u.id
     LEFT JOIN medbook_v2.practitioner_workspaces w ON w.owner_user_id=u.id
     WHERE s.token_hash=$1 AND s.expires_at>now() AND s.revoked_at IS NULL AND u.suspended_at IS NULL`, [hashToken(token)]);
  return result.rows[0] ?? null;
}
export async function signOut(c: PoolClient, token: string) {
  await c.query("UPDATE medbook_v2.sessions SET revoked_at=now() WHERE token_hash=$1 AND revoked_at IS NULL", [hashToken(token)]);
}
