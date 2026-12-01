import { randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import type { PoolClient } from "pg";
import { transaction } from "../booking/service-database";
import {
  passwordKey,
  tokenDigest,
  validNewPassword,
} from "../booking/identity";
import {
  matchingStep,
  normalizeRecoveryCode,
  openFactor,
  platformEnabled,
  sealFactor,
} from "./identity-factors";
import {
  operatorRoles,
  operatorTokenValid,
  platformAudit,
  type Operator,
  type OperatorGrant,
} from "./identity-access";

export * from "./identity-access";
export {
  platformEnabled,
  currentTotp,
  generateTotpSecret,
  newRecoveryCodes,
} from "./identity-factors";

type Login = {
  id: string;
  password_hash: string;
  totp_encrypted: string;
  last_totp_step: string;
  disabled_at: Date | null;
  locked: boolean;
  database_time: Date;
};
const loginFields = `o.id,o.password_hash,o.totp_encrypted,o.last_totp_step,o.disabled_at,
  o.failure_count>=5 AND o.failure_window>clock_timestamp()-interval '15 minutes' AS locked,
  clock_timestamp() AS database_time`;
const dummy = "scrypt-v1$" + "00".repeat(16) + "$" + "00".repeat(32);
async function passwordMatches(password: string, credential: string) {
  const [, salt, expected] = credential.split("$");
  const computed = await passwordKey(password, salt);
  return timingSafeEqual(computed, Buffer.from(expected, "hex"));
}
async function failed(
  c: PoolClient,
  operatorId: string,
  action: string,
  reason: string,
) {
  await c.query(
    `UPDATE platform_operators SET
      failure_count=CASE WHEN failure_window>clock_timestamp()-interval '15 minutes' THEN failure_count+1 ELSE 1 END,
      failure_window=CASE WHEN failure_window>clock_timestamp()-interval '15 minutes' THEN failure_window ELSE clock_timestamp() END
     WHERE id=$1`,
    [operatorId],
  );
  await platformAudit(c, { operatorId, action, outcome: "denied", reason });
}
const newToken = () => randomBytes(32).toString("hex");

export async function startOperatorLogin(
  email: string,
  password: string,
): Promise<string | null> {
  if (!platformEnabled()) return null;
  const normalized = email.trim().toLowerCase();
  if (
    normalized.length > 254 ||
    !normalized ||
    !password ||
    password.length > 128
  )
    return null;
  return transaction(async (c) => {
    const {
      rows: [login],
    } = await c.query<Login>(
      `SELECT ${loginFields} FROM platform_operators o WHERE o.email=$1 FOR UPDATE OF o`,
      [normalized],
    );
    if (!login) {
      // A single bounded bucket avoids retaining guessed email addresses.
      const {
        rows: [bucket],
      } = await c.query<{ attempts: number }>(
        `UPDATE platform_unknown_login_limit SET
         attempts=CASE WHEN window_start>clock_timestamp()-interval '15 minutes' THEN least(attempts+1,25) ELSE 1 END,
         window_start=CASE WHEN window_start>clock_timestamp()-interval '15 minutes' THEN window_start ELSE clock_timestamp() END
         WHERE bucket RETURNING attempts`,
      );
      if (bucket.attempts <= 24) {
        await passwordMatches(password, dummy);
        await platformAudit(c, {
          operatorId: null,
          action: "login.password",
          outcome: "denied",
          reason: "invalid_credentials",
        });
      }
      return null;
    }
    if (login.disabled_at || login.locked) {
      await platformAudit(c, {
        operatorId: login.id,
        action: "login.password",
        outcome: "denied",
        reason: "unavailable",
      });
      return null;
    }
    if (!(await passwordMatches(password, login.password_hash))) {
      await failed(c, login.id, "login.password", "invalid_credentials");
      return null;
    }
    const grant = await c.query(
      "SELECT 1 FROM platform_operator_grants WHERE operator_id=$1 LIMIT 1",
      [login.id],
    );
    if (!grant.rowCount) {
      await platformAudit(c, {
        operatorId: login.id,
        action: "login.password",
        outcome: "denied",
        reason: "no_assignment",
      });
      return null;
    }
    await c.query(
      `DELETE FROM platform_login_challenges WHERE operator_id=$1 AND (
      expires_at<=clock_timestamp() OR token_hash NOT IN (SELECT token_hash FROM platform_login_challenges
      WHERE operator_id=$1 ORDER BY expires_at DESC LIMIT 3))`,
      [login.id],
    );
    const token = newToken();
    await c.query(
      `INSERT INTO platform_login_challenges(token_hash,operator_id,expires_at)
      VALUES ($1,$2,clock_timestamp()+interval '5 minutes')`,
      [tokenDigest(token), login.id],
    );
    await platformAudit(c, {
      operatorId: login.id,
      action: "login.challenge_created",
    });
    return token;
  });
}
async function acceptFactor(
  c: PoolClient,
  login: Login,
  value: string,
  action: string,
) {
  if (login.disabled_at || login.locked) {
    await platformAudit(c, {
      operatorId: login.id,
      action,
      outcome: "denied",
      reason: "unavailable",
    });
    return false;
  }
  const code = value.trim();
  const step = matchingStep(
    openFactor(login.totp_encrypted, login.id),
    code,
    Number(login.last_totp_step),
    login.database_time,
  );
  let usedRecovery = false;
  if (step === null) {
    const recovery = normalizeRecoveryCode(code);
    if (recovery) {
      const result = await c.query(
        `UPDATE platform_recovery_codes SET used_at=clock_timestamp()
         WHERE operator_id=$1 AND code_hash=$2 AND used_at IS NULL`,
        [login.id, tokenDigest(recovery)],
      );
      usedRecovery = result.rowCount === 1;
    }
    if (!usedRecovery) {
      await failed(c, login.id, action, "invalid_factor");
      return false;
    }
  }
  await c.query(
    `UPDATE platform_operators SET last_totp_step=coalesce($2,last_totp_step),
    failure_count=0,failure_window=NULL WHERE id=$1`,
    [login.id, step],
  );
  if (usedRecovery)
    await platformAudit(c, {
      operatorId: login.id,
      action: "login.recovery_used",
      reason: "single_use_code",
    });
  return true;
}

export async function completeOperatorLogin(
  challenge: string | undefined,
  value: string,
): Promise<string | null> {
  if (
    !platformEnabled() ||
    !operatorTokenValid(challenge) ||
    !value ||
    value.length > 80
  )
    return null;
  const digest = tokenDigest(challenge);
  return transaction(async (c) => {
    const {
      rows: [login],
    } = await c.query<Login>(
      `SELECT ${loginFields} FROM platform_operators o
      JOIN platform_login_challenges h ON h.operator_id=o.id WHERE h.token_hash=$1 FOR UPDATE OF o`,
      [digest],
    );
    if (!login) return null;
    const ticket = await c.query(
      `SELECT token_hash FROM platform_login_challenges WHERE token_hash=$1 AND
      expires_at>clock_timestamp() AND EXISTS (SELECT 1 FROM platform_operator_grants WHERE operator_id=$2)
      FOR UPDATE`,
      [digest, login.id],
    );
    if (!ticket.rowCount) {
      await platformAudit(c, {
        operatorId: login.id,
        action: "login.mfa",
        outcome: "denied",
        reason: "challenge_unavailable",
      });
      return null;
    }
    if (!(await acceptFactor(c, login, value, "login.mfa"))) return null;
    await c.query("DELETE FROM platform_login_challenges WHERE token_hash=$1", [
      digest,
    ]);
    const token = newToken();
    const {
      rows: [session],
    } = await c.query<{ id: string }>(
      `INSERT INTO platform_sessions(operator_id,token_hash)
      VALUES ($1,$2) RETURNING id`,
      [login.id, tokenDigest(token)],
    );
    await platformAudit(c, {
      operatorId: login.id,
      action: "login.mfa",
      target: session.id,
    });
    return token;
  });
}
export async function refreshOperatorSession(actor: Operator, value: string) {
  if (!platformEnabled() || !value || value.length > 80) return null;
  return transaction(async (c) => {
    const {
      rows: [login],
    } = await c.query<Login>(
      `SELECT ${loginFields} FROM platform_operators o WHERE o.id=$1 FOR UPDATE OF o`,
      [actor.id],
    );
    if (!login) return null;
    const live = await c.query(
      `SELECT id FROM platform_sessions WHERE id=$1 AND operator_id=$2 AND revoked_at IS NULL
      AND expires_at>clock_timestamp() AND last_active_at>clock_timestamp()-interval '30 minutes'
      AND EXISTS (SELECT 1 FROM platform_operator_grants WHERE operator_id=$2) FOR UPDATE`,
      [actor.sessionId, actor.id],
    );
    if (!live.rowCount) return null;
    if (!(await acceptFactor(c, login, value, "session.reverified")))
      return null;
    const token = newToken();
    // Rotate the row as well as the secret. A request that read the old session
    // before step-up cannot inherit the renewed assurance in its own transaction.
    const {
      rows: [renewed],
    } = await c.query<{ id: string }>(
      `WITH old AS (
         UPDATE platform_sessions SET revoked_at=clock_timestamp() WHERE id=$1
         RETURNING operator_id,created_at,expires_at
       ) INSERT INTO platform_sessions(operator_id,created_at,expires_at,token_hash)
         SELECT operator_id,created_at,expires_at,$2 FROM old RETURNING id`,
      [actor.sessionId, tokenDigest(token)],
    );
    await platformAudit(c, {
      operatorId: actor.id,
      action: "session.reverified",
      target: renewed.id,
    });
    return token;
  });
}

export async function provisionOperator(input: {
  name: string;
  email: string;
  password: string;
  totpSecret: string;
  recoveryCodes: string[];
  grants: OperatorGrant[];
}) {
  const url = new URL(process.env.DATABASE_URL ?? "http://unavailable");
  if (
    !platformEnabled() ||
    !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) ||
    (process.env.MEDBOOK_LOCAL_PREVIEW !== "1" &&
      process.env.MEDBOOK_FIXTURE_SETUP !== "discovery-review")
  ) {
    throw new Error(
      "Only the local fictional operator fixture can use this provisioner.",
    );
  }
  const email = input.email.trim().toLowerCase();
  const codes = input.recoveryCodes.map(normalizeRecoveryCode);
  if (
    !/^[^\s@]+@example\.test$/.test(email) ||
    email.length > 254 ||
    !input.name.trim() ||
    input.name.length > 120 ||
    !validNewPassword(input.password) ||
    new Set(codes).size !== codes.length ||
    codes.includes(null) ||
    !codes.length ||
    !input.grants.length ||
    input.grants.some(({ role }) => !operatorRoles.includes(role))
  ) {
    throw new Error("Invalid fictional operator enrollment.");
  }
  return transaction(async (c) => {
    await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 21339))", [
      email,
    ]);
    const {
      rows: [old],
    } = await c.query<{ id: string }>(
      "SELECT id FROM platform_operators WHERE email=$1",
      [email],
    );
    if (old) return old.id;
    const id = randomUUID(),
      salt = randomBytes(16).toString("hex");
    const hash = await passwordKey(input.password, salt);
    await c.query(
      `INSERT INTO platform_operators(id,name,email,password_hash,totp_encrypted)
      VALUES($1,$2,$3,$4,$5)`,
      [
        id,
        input.name.trim(),
        email,
        "scrypt-v1$" + salt + "$" + hash.toString("hex"),
        sealFactor(input.totpSecret, id),
      ],
    );
    for (const grant of input.grants) {
      const result = await c.query(
        `INSERT INTO platform_operator_grants(operator_id,workspace_id,role)
        SELECT $1,id,$3 FROM workspaces WHERE id=$2 AND NOT demo ON CONFLICT DO NOTHING`,
        [id, grant.workspace, grant.role],
      );
      if (!result.rowCount)
        throw new Error(
          "A distinct named practice is required for each operator grant.",
        );
      await platformAudit(c, {
        operatorId: null,
        workspace: grant.workspace,
        action: "operator.provisioned",
        target: id,
        reason: grant.role,
      });
    }
    for (const code of codes) {
      await c.query(
        "INSERT INTO platform_recovery_codes(operator_id,code_hash) VALUES ($1,$2)",
        [id, tokenDigest(code!)],
      );
    }
    return id;
  });
}
