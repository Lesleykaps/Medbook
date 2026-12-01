import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import test, { after } from "node:test";
import { closePool, db, transaction } from "../lib/booking/database";
import {
  assertOperator,
  completeOperatorLogin,
  currentTotp,
  endOperatorSession,
  generateTotpSecret,
  newRecoveryCodes,
  operatorForToken,
  ownSessions,
  PlatformAccessError,
  platformAudit,
  provisionOperator,
  refreshOperatorSession,
  revokeOwnOtherSessions,
  startOperatorLogin,
} from "../lib/platform/identity";
import { tokenDigest } from "../lib/booking/identity";

after(closePool);
process.env.MEDBOOK_PLATFORM_ENABLED = "1";
process.env.MEDBOOK_PLATFORM_KEY = randomBytes(32).toString("hex");

async function fixture() {
  const workspace = randomUUID(),
    other = randomUUID();
  await db().query("INSERT INTO workspaces(id) VALUES($1),($2)", [
    workspace,
    other,
  ]);
  const email = "operator-" + randomUUID() + "@example.test",
    password = "Fictional only " + randomUUID();
  const secret = generateTotpSecret(),
    recovery = newRecoveryCodes();
  const id = await provisionOperator({
    email,
    name: "Fictional verification reviewer",
    password,
    totpSecret: secret,
    recoveryCodes: recovery,
    grants: [
      { role: "verification", workspace },
      { role: "audit", workspace },
    ],
  });
  return { id, workspace, other, email, password, secret, recovery };
}
async function ticket(f: Awaited<ReturnType<typeof fixture>>) {
  const value = await startOperatorLogin(f.email, f.password);
  assert.ok(value);
  assert.equal(await operatorForToken(value), null);
  return value;
}
async function session(f: Awaited<ReturnType<typeof fixture>>, code: string) {
  const token = await completeOperatorLogin(await ticket(f), code);
  assert.ok(token);
  const actor = await operatorForToken(token);
  assert.ok(actor);
  return { token, actor };
}

test("RFC authenticator vectors match; password alone cannot open an operator session", async () => {
  const vector = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
  assert.equal(currentTotp(vector, 59_000), "287082");
  assert.equal(currentTotp(vector, 1_111_111_109_000), "081804");
  const f = await fixture();
  const attempt = await ticket(f);
  assert.equal(await completeOperatorLogin(attempt, "wrong"), null);
  const code = currentTotp(f.secret);
  const competing = await Promise.all([
    completeOperatorLogin(attempt, code),
    completeOperatorLogin(attempt, code),
  ]);
  assert.equal(competing.filter(Boolean).length, 1);
  assert.equal(await completeOperatorLogin(await ticket(f), code), null);
  const token = competing.find((x) => x !== null)!;
  const actor = await operatorForToken(token);
  assert.equal(actor?.id, f.id);
  const storage = await db().query(
    "SELECT * FROM platform_operators WHERE id=$1",
    [f.id],
  );
  assert.ok(!JSON.stringify(storage.rows).includes(f.secret));
  assert.ok(!JSON.stringify(storage.rows).includes(f.password));
  assert.equal(
    (
      await db().query(
        "SELECT token_hash FROM platform_sessions WHERE operator_id=$1",
        [f.id],
      )
    ).rows[0].token_hash,
    tokenDigest(token),
  );
  assert.equal(
    (
      await db().query(
        "SELECT count(*)::int n FROM sessions WHERE token_hash=$1",
        [tokenDigest(token)],
      )
    ).rows[0].n,
    0,
  );
});
test("operator grants, fresh MFA and revocation are rechecked even for a previously issued actor", async () => {
  const f = await fixture(),
    { actor, token } = await session(f, f.recovery[0]);
  assert.deepEqual(
    await transaction((c) => assertOperator(c, actor, "verification")),
    [f.workspace],
  );
  const denied = (e: unknown) =>
    e instanceof PlatformAccessError && e.code === "denied";
  await assert.rejects(
    transaction((c) => assertOperator(c, actor, "verification", f.other)),
    denied,
  );
  await assert.rejects(
    transaction((c) => assertOperator(c, actor, "support", f.workspace)),
    denied,
  );
  const denials = await db().query(
    "SELECT count(*)::int AS n FROM platform_audit_events WHERE operator_id=$1 AND outcome='denied' AND action='access.checked'",
    [f.id],
  );
  assert.equal(denials.rows[0].n, 2);
  await db().query(
    "UPDATE platform_sessions SET verified_at=now()-interval '11 minutes' WHERE id=$1",
    [actor.sessionId],
  );
  await assert.rejects(
    transaction((c) =>
      assertOperator(c, actor, "verification", f.workspace, true),
    ),
    (e: unknown) => e instanceof PlatformAccessError && e.code === "mfa",
  );
  assert.equal(await refreshOperatorSession(actor, f.recovery[0]), null);
  const rotated = await refreshOperatorSession(actor, f.recovery[1]);
  assert.ok(rotated);
  assert.equal(await operatorForToken(token), null);
  const fresh = await operatorForToken(rotated);
  assert.ok(fresh);
  assert.notEqual(fresh.sessionId, actor.sessionId);
  await assert.rejects(
    transaction((c) =>
      assertOperator(c, actor, "verification", f.workspace, true),
    ),
    (e: unknown) => e instanceof PlatformAccessError && e.code === "session",
  );
  await transaction((c) =>
    assertOperator(c, fresh, "verification", f.workspace, true),
  );
  await db().query(
    "DELETE FROM platform_operator_grants WHERE operator_id=$1 AND role='verification'",
    [f.id],
  );
  await assert.rejects(
    transaction((c) => assertOperator(c, fresh, "verification", f.workspace)),
    denied,
  );
  await endOperatorSession(rotated);
  assert.equal(await operatorForToken(rotated), null);
  await assert.rejects(
    transaction((c) => assertOperator(c, fresh, "audit", f.workspace)),
    (e: unknown) => e instanceof PlatformAccessError && e.code === "session",
  );
});
test("recovery, expiries and signing out other operator sessions preserve only the current session", async () => {
  const f = await fixture(),
    first = await session(f, f.recovery[0]),
    second = await session(f, f.recovery[1]);
  const pending = await ticket(f);
  assert.equal((await ownSessions(first.actor)).length, 2);
  assert.equal(await revokeOwnOtherSessions(first.actor), 1);
  assert.equal(await operatorForToken(second.token), null);
  assert.equal(await completeOperatorLogin(pending, f.recovery[2]), null);
  assert.ok(await operatorForToken(first.token));
  const expired = await ticket(f);
  await db().query(
    "UPDATE platform_login_challenges SET expires_at=now()-interval '1 second' WHERE token_hash=$1",
    [tokenDigest(expired)],
  );
  assert.equal(await completeOperatorLogin(expired, f.recovery[2]), null);
  await db().query(
    "UPDATE platform_sessions SET last_active_at=now()-interval '31 minutes' WHERE id=$1",
    [first.actor.sessionId],
  );
  assert.equal(await operatorForToken(first.token), null);
  const absolute = await session(f, f.recovery[2]);
  await db().query(
    "UPDATE platform_sessions SET expires_at=now()-interval '1 second' WHERE id=$1",
    [absolute.actor.sessionId],
  );
  assert.equal(await operatorForToken(absolute.token), null);
});
test("failures across password and MFA are rate limited and sensitive audit events are permanent", async () => {
  const f = await fixture(),
    pending = await ticket(f);
  for (let i = 0; i < 4; i++)
    assert.equal(await completeOperatorLogin(pending, "incorrect"), null);
  assert.equal(await startOperatorLogin(f.email, "incorrect"), null);
  assert.equal(
    await completeOperatorLogin(pending, currentTotp(f.secret)),
    null,
  );
  assert.equal(await startOperatorLogin(f.email, f.password), null);
  await db().query(
    "UPDATE platform_operators SET failure_window=now()-interval '16 minutes' WHERE id=$1",
    [f.id],
  );
  const { actor } = await session(f, f.recovery[0]);
  const event = await transaction((c) =>
    platformAudit(c, {
      operatorId: actor.id,
      workspace: f.workspace,
      action: "access.rehearsed",
      target: "verification",
      reason: "fixture_check",
    }),
  );
  await assert.rejects(
    db().query(
      "UPDATE platform_audit_events SET reason='replaced' WHERE id=$1",
      [event],
    ),
    /permanent/,
  );
  await assert.rejects(
    db().query("DELETE FROM platform_audit_events WHERE id=$1", [event]),
    /permanent/,
  );
  const history = JSON.stringify(
    (
      await db().query(
        "SELECT * FROM platform_audit_events WHERE operator_id=$1",
        [f.id],
      )
    ).rows,
  );
  for (const secret of [f.password, f.secret, ...f.recovery, f.email])
    assert.ok(!history.includes(secret));
});
