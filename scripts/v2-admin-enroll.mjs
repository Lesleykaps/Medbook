import { randomUUID } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import pg from 'pg';
import { newFactorSecret, sealFactor } from '../lib/v2/admin-factor.ts';

const permissions = new Set(['verification', 'finance', 'support', 'security', 'operations']);
const args = Object.fromEntries(process.argv.slice(2).map(value => {
  const match = /^--(email|permissions|mode)=(.+)$/.exec(value);
  if (!match) throw new Error('Use --email, --permissions and --mode=enroll|rotate');
  return [match[1], match[2]];
}));
const email = args.email?.trim().toLowerCase();
const requested = args.permissions?.split(',').map(value => value.trim());
const mode = args.mode || 'enroll';
if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) ||
  !requested?.length || requested.some(value => !permissions.has(value)) ||
  new Set(requested).size !== requested.length || !['enroll', 'rotate'].includes(mode))
  throw new Error('Provide a verified account email, distinct valid permissions and mode=enroll|rotate');
const connectionString = process.env.MEDBOOK_V2_OWNER_DATABASE_URL;
if (!connectionString || !process.env.MEDBOOK_V2_ADMIN_FACTOR_KEY)
  throw new Error('V2 owner database URL and factor encryption key are required');
const directory = path.resolve('.medbook/admin-enrollment');
await mkdir(directory, { recursive: true, mode: 0o700 });
const output = path.join(directory, `${randomUUID()}.txt`);
const client = new pg.Client({ connectionString });
await client.connect();
let fileCreated = false;
try {
  await client.query('BEGIN');
  const user = await client.query(
    'SELECT id,email_verified_at,suspended_at FROM medbook_v2.users WHERE email=$1 FOR UPDATE', [email]);
  if (!user.rowCount || !user.rows[0].email_verified_at || user.rows[0].suspended_at)
    throw new Error('The V2 account must exist, be verified and not be suspended');
  const userId = user.rows[0].id;
  const current = await client.query('SELECT 1 FROM medbook_v2.admin_factors WHERE user_id=$1 FOR UPDATE', [userId]);
  if ((mode === 'enroll' && current.rowCount) || (mode === 'rotate' && !current.rowCount))
    throw new Error(mode === 'enroll' ? 'Administrator already enrolled' : 'Administrator has no factor to rotate');
  const secret = newFactorSecret();
  const uri = `otpauth://totp/MedBook:${encodeURIComponent(email)}?secret=${secret}&issuer=MedBook&algorithm=SHA1&digits=6&period=30`;
  await writeFile(output, `Administrator: ${email}\nPermissions: ${requested.join(', ')}\nAuthenticator URI: ${uri}\n`,
    { flag: 'wx', mode: 0o600 });
  fileCreated = true;
  if (mode === 'enroll') {
    await client.query('INSERT INTO medbook_v2.admin_factors(user_id,secret_encrypted) VALUES($1,$2)',
      [userId, sealFactor(secret, userId)]);
  } else {
    await client.query('UPDATE medbook_v2.admin_factors SET secret_encrypted=$2,last_totp_step=-1 WHERE user_id=$1',
      [userId, sealFactor(secret, userId)]);
    await client.query('UPDATE medbook_v2.sessions SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL', [userId]);
    await client.query('DELETE FROM medbook_v2.platform_grants WHERE user_id=$1', [userId]);
  }
  for (const permission of requested)
    await client.query('INSERT INTO medbook_v2.platform_grants(user_id,permission) VALUES($1,$2)', [userId,permission]);
  await client.query("INSERT INTO medbook_v2.audit_events(action,subject_type,subject_id) VALUES($1,'user',$2)",
    [`admin.${mode}`,userId]);
  await client.query('COMMIT');
  console.log(`Administrator ${mode} completed. Transfer the authenticator setup file securely, then delete it: ${output}`);
} catch (error) {
  await client.query('ROLLBACK');
  if (fileCreated) await rm(output, { force: true });
  throw error;
} finally { await client.end(); }
