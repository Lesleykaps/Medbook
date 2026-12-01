import { Pool, type PoolClient } from "pg";
import { db, transaction } from "../booking/service-database";
import { tokenDigest } from "../booking/identity";
import { platformEnabled } from "./identity-factors";

export const operatorRoles = [
  "verification",
  "operations",
  "finance",
  "support",
  "audit",
  "security",
] as const;
export type PlatformRole = (typeof operatorRoles)[number];
export type OperatorGrant = { role: PlatformRole; workspace: string };
export type Operator = {
  id: string;
  name: string;
  email: string;
  sessionId: string;
  freshUntil: Date;
  grants: OperatorGrant[];
};
export type PlatformAudit = {
  operatorId: string | null;
  workspace?: string | null;
  action: string;
  target?: string | null;
  outcome?: "allowed" | "denied";
  reason?: string | null;
};
type Query = Pick<PoolClient, "query">;
export class PlatformAccessError extends Error {
  constructor(public readonly code: "denied" | "mfa" | "session") {
    super(
      code === "mfa"
        ? "Verify your identity again before continuing."
        : code === "session"
          ? "Sign in to MedBook Admin."
          : "This work requires an assigned operator permission.",
    );
  }
}
export async function platformAudit(c: Query, event: PlatformAudit) {
  const {
    rows: [record],
  } = await c.query<{ id: string }>(
    `INSERT INTO platform_audit_events (operator_id,workspace_id,action,target,outcome,reason)
     VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
    [
      event.operatorId,
      event.workspace || null,
      event.action,
      event.target || null,
      event.outcome ?? "allowed",
      event.reason || null,
    ],
  );
  return record.id;
}

const globals = globalThis as typeof globalThis & {
  medbookPlatformDenials?: Pool;
};
// A rejected domain transaction rolls back. Record its denial separately, with a
// bounded pool so many failing transactions cannot starve their own audit writes.
export async function durableDenial(event: Omit<PlatformAudit, "outcome">) {
  if (!platformEnabled()) return;
  const pool = (globals.medbookPlatformDenials ??= new Pool({
    connectionString: process.env.MEDBOOK_SERVICE_DATABASE_URL,
    max: 2,
    allowExitOnIdle: true,
  }));
  return platformAudit(pool, { ...event, outcome: "denied" });
}

const tokenFormat = /^[a-f0-9]{64}$/;
export const operatorTokenValid = (value?: string): value is string =>
  !!value && tokenFormat.test(value);
const liveSession = `s.revoked_at IS NULL AND o.disabled_at IS NULL AND
  s.expires_at>clock_timestamp() AND s.last_active_at>clock_timestamp()-interval '30 minutes'`;
type SessionRow = Omit<Operator, "grants">;
export async function operatorForToken(
  token?: string,
): Promise<Operator | null> {
  if (!platformEnabled() || !operatorTokenValid(token)) return null;
  const digest = tokenDigest(token);
  return transaction(async (c) => {
    await c.query(
      `UPDATE platform_sessions s SET last_active_at=clock_timestamp() FROM platform_operators o
       WHERE o.id=s.operator_id AND s.token_hash=$1 AND ${liveSession}
         AND s.last_active_at<clock_timestamp()-interval '1 minute'`,
      [digest],
    );
    const {
      rows: [operator],
    } = await c.query<SessionRow>(
      `SELECT o.id,o.name,o.email,s.id AS "sessionId",s.verified_at+interval '10 minutes' AS "freshUntil"
       FROM platform_sessions s JOIN platform_operators o ON o.id=s.operator_id
       WHERE s.token_hash=$1 AND ${liveSession}`,
      [digest],
    );
    if (!operator) return null;
    const { rows: grants } = await c.query<OperatorGrant>(
      "SELECT role,workspace_id AS workspace FROM platform_operator_grants WHERE operator_id=$1 ORDER BY role,workspace_id",
      [operator.id],
    );
    return grants.length ? { ...operator, grants } : null;
  });
}
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export async function assertOperator(
  c: Query,
  actor: Operator,
  role: PlatformRole,
  workspace?: string,
  fresh = false,
): Promise<string[]> {
  if (!platformEnabled()) throw new PlatformAccessError("session");
  const {
    rows: [session],
  } = await c.query<{ fresh: boolean }>(
    // All membership, challenge and session changes lock the operator first.
    `WITH account AS MATERIALIZED (
       SELECT id,disabled_at FROM platform_operators WHERE id=$2 AND disabled_at IS NULL FOR SHARE
     ) SELECT s.verified_at>clock_timestamp()-interval '10 minutes' AS fresh
     FROM account o JOIN platform_sessions s ON s.operator_id=o.id
     WHERE s.id=$1 AND ${liveSession} FOR SHARE OF s`,
    [actor.sessionId, actor.id],
  );
  const scopes =
    session && (!workspace || uuid.test(workspace))
      ? (
          await c.query<{ workspace: string }>(
            `SELECT workspace_id AS workspace FROM platform_operator_grants
         WHERE operator_id=$1 AND role=$2 AND ($3::uuid IS NULL OR workspace_id=$3) ORDER BY workspace_id FOR SHARE`,
            [actor.id, role, workspace ?? null],
          )
        ).rows.map((row) => row.workspace)
      : [];
  const problem = !session
    ? "session"
    : !scopes.length
      ? "denied"
      : fresh && !session.fresh
        ? "mfa"
        : null;
  if (problem) {
    await durableDenial({
      operatorId: actor.id,
      workspace: workspace && uuid.test(workspace) ? workspace : null,
      action: "access.checked",
      target: role,
      reason: problem,
    });
    throw new PlatformAccessError(problem);
  }
  return scopes;
}

export async function ownSessions(actor: Operator) {
  const grants = actor.grants[0];
  if (!grants) throw new PlatformAccessError("denied");
  return transaction(async (c) => {
    await assertOperator(c, actor, grants.role, grants.workspace);
    return (
      await c.query<{
        id: string;
        created: Date;
        last_active: Date;
        expires: Date;
      }>(
        `SELECT id,created_at AS created,last_active_at AS last_active,expires_at AS expires
       FROM platform_sessions WHERE operator_id=$1 AND revoked_at IS NULL AND expires_at>clock_timestamp()
       AND last_active_at>clock_timestamp()-interval '30 minutes' ORDER BY created_at DESC`,
        [actor.id],
      )
    ).rows;
  });
}

export async function endOperatorSession(token?: string) {
  if (!platformEnabled() || !operatorTokenValid(token)) return;
  await transaction(async (c) => {
    const {
      rows: [session],
    } = await c.query<{ operator_id: string; id: string }>(
      `UPDATE platform_sessions SET revoked_at=clock_timestamp() WHERE token_hash=$1 AND revoked_at IS NULL
       RETURNING operator_id,id`,
      [tokenDigest(token)],
    );
    if (session)
      await platformAudit(c, {
        operatorId: session.operator_id,
        action: "session.signed_out",
        target: session.id,
      });
  });
}

export async function revokeOwnOtherSessions(actor: Operator) {
  const grant = actor.grants[0];
  if (!grant) throw new PlatformAccessError("denied");
  return transaction(async (c) => {
    // Serialize account-wide revocations to preserve the last completed request.
    await c.query("SELECT id FROM platform_operators WHERE id=$1 FOR UPDATE", [
      actor.id,
    ]);
    await assertOperator(c, actor, grant.role, grant.workspace, true);
    const result = await c.query(
      "UPDATE platform_sessions SET revoked_at=clock_timestamp() WHERE operator_id=$1 AND id<>$2 AND revoked_at IS NULL",
      [actor.id, actor.sessionId],
    );
    await c.query(
      "DELETE FROM platform_login_challenges WHERE operator_id=$1",
      [actor.id],
    );
    await platformAudit(c, {
      operatorId: actor.id,
      action: "session.revoked_others",
      target: actor.id,
      reason: "operator_request",
    });
    return result.rowCount ?? 0;
  });
}
export async function clearOperatorChallenge(token?: string) {
  if (platformEnabled() && operatorTokenValid(token))
    await db().query(
      "DELETE FROM platform_login_challenges WHERE token_hash=$1",
      [tokenDigest(token)],
    );
}
