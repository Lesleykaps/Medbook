import { randomBytes } from "node:crypto";
import type { PoolClient } from "pg";
import { db, transaction } from "./service-database";
import { tokenDigest } from "./identity";
import {
  generateTotpSecret,
  sealFactor,
  openFactor,
  matchingStep,
  newRecoveryCodes,
  normalizeRecoveryCode,
} from "../platform/identity-factors";
import { BookingError } from "./operations";
import type { Role } from "./types";
export const staffMfaAvailable = () =>
  /^[a-f0-9]{64}$/i.test(process.env.MEDBOOK_STAFF_MFA_KEY ?? "");
const stateSql = `SELECT s.workspace_id,s.account_id,a.role,f.enrolled_at IS NOT NULL AS enrolled,s.mfa_verified_at IS NOT NULL AS verified,
  s.issued_at>statement_timestamp()-interval '10 minutes' AS fresh,s.mfa_verified_at>statement_timestamp()-interval '10 minutes' AS fresh_factor,
  EXISTS(SELECT FROM clinic_mfa_policies p WHERE p.workspace_id=s.workspace_id) AS policy,
  EXISTS(SELECT FROM practice_owners o WHERE (o.workspace_id,o.account_id)=(s.workspace_id,s.account_id)) AS owner
  FROM sessions s JOIN accounts a ON (a.workspace_id,a.id)=(s.workspace_id,s.account_id) JOIN workspaces w ON w.id=s.workspace_id
  LEFT JOIN clinic_mfa_factors f ON (f.workspace_id,f.account_id)=(s.workspace_id,s.account_id)
  WHERE s.token_hash=$1 AND s.expires_at>statement_timestamp() AND a.disabled_at IS NULL AND a.role IN ('doctor','admin','receptionist') AND NOT w.demo`;
type State = {
  workspace_id: string;
  account_id: string;
  role: Role;
  enrolled: boolean;
  verified: boolean;
  fresh: boolean;
  fresh_factor: boolean;
  policy: boolean;
  owner: boolean;
};
async function state(
  token: string,
  c: Pick<PoolClient, "query">,
  lock = false,
) {
  if (!/^[0-9a-f]{64}$/.test(token)) return null;
  return (
    (
      await c.query<State>(stateSql + (lock ? " FOR UPDATE OF a,s" : ""), [
        tokenDigest(token),
      ])
    ).rows[0] ?? null
  );
}
export const readStaffMfa = (token: string) => state(token, db());
export const needsStaffChallenge = (s: State | null) =>
  Boolean(s && !s.verified && (s.enrolled || (s.role === "admin" && s.policy)));
const binding = (s: State) => "clinic/" + s.workspace_id + "/" + s.account_id;
export async function beginStaffFactor(token: string) {
  if (!staffMfaAvailable())
    throw new BookingError("Authenticator setup is unavailable.");
  return transaction(async (c) => {
    const s = await state(token, c, true);
    if (!s || !s.fresh || s.enrolled)
      throw new BookingError(
        "Sign in again before setting up an authenticator.",
      );
    const secret = generateTotpSecret();
    await c.query(
      `INSERT INTO clinic_mfa_factors(workspace_id,account_id,encrypted,draft_session) VALUES($1,$2,$3,$4)
      ON CONFLICT(workspace_id,account_id) DO UPDATE SET encrypted=excluded.encrypted,draft_session=excluded.draft_session
      WHERE clinic_mfa_factors.enrolled_at IS NULL`,
      [
        s.workspace_id,
        s.account_id,
        sealFactor(secret, binding(s), "clinic"),
        tokenDigest(token),
      ],
    );
    return secret;
  });
}
export async function verifyStaffFactor(token: string, code: string) {
  if (!staffMfaAvailable() || code.length > 64) return null;
  return transaction(async (c) => {
    const s = await state(token, c, true);
    if (!s || !s.fresh || s.verified) return null;
    const {
      rows: [f],
    } = await c.query(
      `SELECT *,COALESCE(window_start>now()-interval '15 minutes',false) recent FROM clinic_mfa_factors
      WHERE workspace_id=$1 AND account_id=$2 FOR UPDATE`,
      [s.workspace_id, s.account_id],
    );
    if (
      !f ||
      (!s.enrolled && f.draft_session !== tokenDigest(token)) ||
      (f.recent && f.failed >= 5)
    )
      return null;
    const recovery = normalizeRecoveryCode(code);
    const digest = recovery ? tokenDigest(binding(s) + "/" + recovery) : null;
    const step = matchingStep(
      openFactor(f.encrypted, binding(s), "clinic"),
      code,
      Number(f.last_step),
      new Date(),
    );
    const recovering =
      s.enrolled && digest !== null && f.recovery.includes(digest);
    if (step === null && !recovering) {
      await c.query(
        "UPDATE clinic_mfa_factors SET failed=$3,window_start=CASE WHEN $4 THEN window_start ELSE now() END WHERE workspace_id=$1 AND account_id=$2",
        [s.workspace_id, s.account_id, f.recent ? f.failed + 1 : 1, f.recent],
      );
      return null;
    }
    const codes = s.enrolled ? [] : newRecoveryCodes();
    const remaining = s.enrolled
      ? f.recovery.filter((v: string) => v !== digest)
      : codes.map((code) =>
          tokenDigest(binding(s) + "/" + normalizeRecoveryCode(code)),
        );
    await c.query(
      "UPDATE clinic_mfa_factors SET enrolled_at=COALESCE(enrolled_at,now()),draft_session=NULL,last_step=$3,recovery=$4,failed=0,window_start=NULL WHERE workspace_id=$1 AND account_id=$2",
      [s.workspace_id, s.account_id, step ?? f.last_step, remaining],
    );
    if (!s.enrolled)
      await c.query(
        "DELETE FROM sessions WHERE workspace_id=$1 AND account_id=$2 AND token_hash<>$3",
        [s.workspace_id, s.account_id, tokenDigest(token)],
      );
    const rotated = randomBytes(32).toString("hex");
    await c.query(
      "UPDATE sessions SET token_hash=$2,mfa_verified_at=now() WHERE token_hash=$1",
      [tokenDigest(token), tokenDigest(rotated)],
    );
    await c.query(
      "INSERT INTO practice_audit(workspace_id,actor_id,event,reason) VALUES($1,$2,'staff.mfa',$3)",
      [
        s.workspace_id,
        s.account_id,
        !s.enrolled
          ? "enrolled"
          : recovering
            ? "recovery_code"
            : "authenticator",
      ],
    );
    return { token: rotated, codes, role: s.role };
  });
}
export async function requireAdminMfa(token: string) {
  return transaction(async (c) => {
    const s = await state(token, c, true);
    if (!s?.owner || !s.fresh_factor || !s.enrolled || !s.verified)
      throw new BookingError(
        "The practice owner must sign in with a recent authenticator check.",
      );
    await c.query(
      "INSERT INTO clinic_mfa_policies(workspace_id,set_by) VALUES($1,$2) ON CONFLICT DO NOTHING",
      [s.workspace_id, s.account_id],
    );
    await c.query(
      "INSERT INTO practice_audit(workspace_id,actor_id,event,reason) VALUES($1,$2,'access.admin_mfa','owner_requirement')",
      [s.workspace_id, s.account_id],
    );
  });
}
