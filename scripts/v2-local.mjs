import { randomBytes } from 'node:crypto';
import { mkdtemp, readFile, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createServer } from 'node:net';
import { spawn } from 'node:child_process';
import EmbeddedPostgres from 'embedded-postgres';
import pg from 'pg';

const root = await mkdtemp(path.join(tmpdir(), 'medbook-v2-local-'));
const probe = createServer();
await new Promise((resolve, reject) => probe.once('error', reject).listen(0, '127.0.0.1', resolve));
const port = probe.address().port;
await new Promise(resolve => probe.close(resolve));
const password = randomBytes(24).toString('hex');
const webPassword = randomBytes(24).toString('hex');
const connectionString = `postgresql://medbook:${password}@127.0.0.1:${port}/postgres`;
const db = new EmbeddedPostgres({ databaseDir: path.join(root, 'postgres'), user: 'medbook', password,
  port, persistent: true, autoRehydrateSymlinks: true, authMethod: 'scram-sha-256',
  initdbFlags: ['--encoding=UTF8', '--locale=C'], postgresFlags: ['-h', '127.0.0.1'],
  onLog: () => {}, onError: () => {} });
let app;
try {
  await db.initialise();
  await db.start();
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    await client.query(await readFile(new URL('../db/v2/001-foundation.sql', import.meta.url), 'utf8'));
    await client.query(await readFile(new URL('../db/v2/002-auth.sql', import.meta.url), 'utf8'));
    await client.query(await readFile(new URL('../db/v2/003-practitioner-profile.sql', import.meta.url), 'utf8'));
    await client.query(await readFile(new URL('../db/v2/004-service-drafts.sql', import.meta.url), 'utf8'));
    await client.query(await readFile(new URL('../db/v2/005-availability-drafts.sql', import.meta.url), 'utf8'));
    await client.query(`CREATE ROLE medbook_v2_local_web LOGIN PASSWORD '${webPassword}'`);
    await client.query('GRANT medbook_v2_web TO medbook_v2_local_web');
  } finally { await client.end(); }
  app = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'dev', '--webpack', '-p', '3478', '-H', '127.0.0.1'], {
    stdio: 'inherit', env: { ...process.env, MEDBOOK_V2_AUTH_DATABASE_URL: connectionString,
      MEDBOOK_V2_WEB_DATABASE_URL: `postgresql://medbook_v2_local_web:${webPassword}@127.0.0.1:${port}/postgres`,
      MEDBOOK_V2_EMAIL_MODE: 'preview', MEDBOOK_V2_PUBLIC_ORIGIN: 'http://127.0.0.1:3478' },
  });
  console.log('V2 local URL: http://127.0.0.1:3478/register');
  await new Promise(resolve => app.once('exit', resolve));
} finally {
  if (app && app.exitCode === null) app.kill();
  await db.stop().catch(() => {});
  const actual = await realpath(root);
  if (path.dirname(actual) === await realpath(tmpdir()) && /^medbook-v2-local-[a-zA-Z0-9]{6}$/.test(path.basename(actual)))
    await rm(actual, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 });
}
