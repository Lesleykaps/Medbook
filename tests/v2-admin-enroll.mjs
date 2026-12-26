import assert from 'node:assert/strict';
import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { readFile, rm } from 'node:fs/promises';
import pg from 'pg';
import { openFactor } from '../lib/v2/admin-factor.ts';
import { hashPassword } from '../lib/v2/auth.ts';

const config = JSON.parse(await readFile('.medbook/v2-preview/config.json', 'utf8'));
const email = `admin-enroll-${randomUUID()}@medbook.test`;
const connectionString = `postgresql://medbook:${config.ownerPassword}@127.0.0.1:${config.port}/postgres`;
const client = new pg.Client({ connectionString });
await client.connect();
process.env.MEDBOOK_V2_ADMIN_FACTOR_KEY = config.adminFactorKey;
let userId;
const files = [];
const invoke = (mode, scopes) => spawnSync(process.execPath,
  ['--import', 'tsx', 'scripts/v2-admin-enroll.mjs', `--email=${email}`, `--permissions=${scopes}`, `--mode=${mode}`],
  { encoding: 'utf8', env: { ...process.env, MEDBOOK_V2_OWNER_DATABASE_URL: connectionString } });
try {
  userId = (await client.query(
    'INSERT INTO medbook_v2.users(email,name,password_hash,email_verified_at) VALUES($1,$2,$3,now()) RETURNING id',
    [email, 'Fictional Enrollment Operator', await hashPassword(randomUUID())])).rows[0].id;
  let run = invoke('enroll', 'verification');
  assert.equal(run.status, 0, run.stderr);
  let file = /then delete it: (.+)/.exec(run.stdout)?.[1].trim();
  assert.ok(file);
  files.push(file);
  let secret = /secret=([A-Z2-7]+)/.exec(await readFile(file, 'utf8'))?.[1];
  let factor = await client.query('SELECT secret_encrypted FROM medbook_v2.admin_factors WHERE user_id=$1', [userId]);
  assert.equal(openFactor(factor.rows[0].secret_encrypted, userId), secret);
  assert.deepEqual((await client.query('SELECT permission FROM medbook_v2.platform_grants WHERE user_id=$1', [userId])).rows.map(row => row.permission), ['verification']);
  assert.notEqual(invoke('enroll', 'finance').status, 0, 'duplicate enrollment must fail');
  const token = randomBytes(32).toString('base64url');
  await client.query("INSERT INTO medbook_v2.sessions(user_id,token_hash,expires_at) VALUES($1,$2,now()+interval '1 day')",
    [userId,createHash('sha256').update(token).digest()]);
  run = invoke('rotate', 'finance');
  assert.equal(run.status, 0, run.stderr);
  file = /then delete it: (.+)/.exec(run.stdout)?.[1].trim();
  assert.ok(file);
  files.push(file);
  secret = /secret=([A-Z2-7]+)/.exec(await readFile(file, 'utf8'))?.[1];
  factor = await client.query('SELECT secret_encrypted FROM medbook_v2.admin_factors WHERE user_id=$1', [userId]);
  assert.equal(openFactor(factor.rows[0].secret_encrypted, userId), secret);
  assert.deepEqual((await client.query('SELECT permission FROM medbook_v2.platform_grants WHERE user_id=$1', [userId])).rows.map(row => row.permission), ['finance']);
  assert.equal((await client.query('SELECT revoked_at IS NOT NULL AS revoked FROM medbook_v2.sessions WHERE user_id=$1', [userId])).rows[0].revoked, true);
  assert.equal((await client.query("SELECT count(*)::int AS count FROM medbook_v2.audit_events WHERE subject_id=$1 AND action LIKE 'admin.%'", [userId])).rows[0].count, 2);
  console.log('Verified one-time administrator enrollment, least grants, duplicate denial and factor rotation with session revocation');
} finally {
  for (const file of files) await rm(file, { force: true });
  if (userId) {
    await client.query('DELETE FROM medbook_v2.audit_events WHERE subject_id=$1', [userId]);
    await client.query('DELETE FROM medbook_v2.sessions WHERE user_id=$1', [userId]);
    await client.query('DELETE FROM medbook_v2.platform_grants WHERE user_id=$1', [userId]);
    await client.query('DELETE FROM medbook_v2.admin_factors WHERE user_id=$1', [userId]);
    await client.query('DELETE FROM medbook_v2.users WHERE id=$1', [userId]);
  }
  await client.end();
}
