import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createServer } from 'node:net';
import { spawn } from 'node:child_process';
import EmbeddedPostgres from 'embedded-postgres';
import pg from 'pg';

// This database lives only in the ignored local preview directory. It survives
// a stopped Next.js process, so user testing can resume without losing accounts.
const root = path.resolve('.medbook/v2-preview');
if (process.argv.slice(2).some(argument => argument !== '--seed')) throw new Error('Only --seed is supported');
const seed = process.argv.includes('--seed');
await mkdir(root, { recursive: true });
const configFile = path.join(root, 'config.json');
let config;
if (existsSync(configFile)) {
  config = JSON.parse(await readFile(configFile, 'utf8'));
} else {
  const probe = createServer();
  await new Promise((resolve, reject) => probe.once('error', reject).listen(0, '127.0.0.1', resolve));
  const port = probe.address().port;
  await new Promise(resolve => probe.close(resolve));
  config = { port, ownerPassword: randomBytes(24).toString('hex'), authPassword: randomBytes(24).toString('hex'),
    webPassword: randomBytes(24).toString('hex'), publicPassword: randomBytes(24).toString('hex'), scannerPassword: randomBytes(24).toString('hex'),
    mailerPassword: randomBytes(24).toString('hex'),
    adminFactorKey: randomBytes(32).toString('hex'),
    evidenceKey: randomBytes(32).toString('hex') };
  await writeFile(configFile, JSON.stringify(config), { flag: 'wx', mode: 0o600 });
}
if (!config.adminFactorKey || !config.evidenceKey || !config.publicPassword || !config.scannerPassword || !config.mailerPassword) {
  config.adminFactorKey ||= randomBytes(32).toString('hex');
  config.evidenceKey ||= randomBytes(32).toString('hex');
  config.publicPassword ||= randomBytes(24).toString('hex');
  config.scannerPassword ||= randomBytes(24).toString('hex');
  config.mailerPassword ||= randomBytes(24).toString('hex');
  await writeFile(configFile, JSON.stringify(config), { mode: 0o600 });
}

const ownerUrl = `postgresql://medbook:${config.ownerPassword}@127.0.0.1:${config.port}/postgres`;
const db = new EmbeddedPostgres({ databaseDir: path.join(root, 'postgres'), user: 'medbook', password: config.ownerPassword,
  port: config.port, persistent: true, autoRehydrateSymlinks: true, authMethod: 'scram-sha-256',
  initdbFlags: ['--encoding=UTF8', '--locale=C'], postgresFlags: ['-h', '127.0.0.1'],
  onLog: message => { if (/\b(FATAL|ERROR):/.test(message)) console.error('Local PostgreSQL:', message.trim()); },
  onError: error => console.error('Local PostgreSQL:', error) });
let app;
try {
  if (!existsSync(path.join(root, 'postgres', 'PG_VERSION'))) await db.initialise();
  try { await db.start(); } catch { throw new Error('Isolated local PostgreSQL could not start; check for an old preview process.'); }
  const client = new pg.Client({ connectionString: ownerUrl });
  await client.connect();
  try {
    const migrationDir = new URL('../db/v2/', import.meta.url);
    const files = (await readdir(migrationDir)).filter(name => /^\d{3}-.*\.sql$/.test(name)).sort();
    for (const name of files) {
      if (name !== files[0]) {
        const done = await client.query('SELECT 1 FROM medbook_v2._dev_migrations WHERE name=$1', [name]);
        if (done.rowCount) continue;
      } else if (existsSync(path.join(root, 'foundation-applied'))) continue;
      await client.query('BEGIN');
      try {
        await client.query(await readFile(new URL(name, migrationDir), 'utf8'));
        await client.query('COMMIT');
      } catch (error) { await client.query('ROLLBACK'); throw error; }
      if (name === files[0]) {
        await client.query('CREATE TABLE medbook_v2._dev_migrations(name text PRIMARY KEY)');
        await writeFile(path.join(root, 'foundation-applied'), '', { flag: 'wx' });
      } else {
        await client.query('INSERT INTO medbook_v2._dev_migrations(name) VALUES($1)', [name]);
      }
    }
    const roles = await client.query("SELECT rolname FROM pg_roles WHERE rolname IN ('medbook_v2_local_auth','medbook_v2_local_web','medbook_v2_local_public','medbook_v2_local_scanner','medbook_v2_local_mailer')");
    const existing = new Set(roles.rows.map(row => row.rolname));
    if (!existing.has('medbook_v2_local_auth')) {
      await client.query(`CREATE ROLE medbook_v2_local_auth LOGIN PASSWORD '${config.authPassword}'`);
      await client.query('GRANT medbook_v2_auth TO medbook_v2_local_auth');
    }
    if (!existing.has('medbook_v2_local_web')) {
      await client.query(`CREATE ROLE medbook_v2_local_web LOGIN PASSWORD '${config.webPassword}'`);
      await client.query('GRANT medbook_v2_web TO medbook_v2_local_web');
    }
    if (!existing.has('medbook_v2_local_public')) {
      await client.query(`CREATE ROLE medbook_v2_local_public LOGIN PASSWORD '${config.publicPassword}'`);
      await client.query('GRANT medbook_v2_public TO medbook_v2_local_public');
    }
    if (!existing.has('medbook_v2_local_scanner')) {
      await client.query(`CREATE ROLE medbook_v2_local_scanner LOGIN PASSWORD '${config.scannerPassword}'`);
      await client.query('GRANT medbook_v2_scanner TO medbook_v2_local_scanner');
    }
    if (!existing.has('medbook_v2_local_mailer')) {
      await client.query(`CREATE ROLE medbook_v2_local_mailer LOGIN PASSWORD '${config.mailerPassword}'`);
      await client.query('GRANT medbook_v2_mailer TO medbook_v2_local_mailer');
    }
  } finally { await client.end(); }
  if (seed && !existsSync(path.join(root, 'test-accounts.json'))) {
    await import('./v2-seed.mjs');
    config = JSON.parse(await readFile(configFile, 'utf8'));
  }
  app = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'dev', '--webpack', '-p', '3478', '-H', '127.0.0.1'], {
    stdio: 'inherit', env: { ...process.env,
      MEDBOOK_V2_AUTH_DATABASE_URL: `postgresql://medbook_v2_local_auth:${config.authPassword}@127.0.0.1:${config.port}/postgres`,
      MEDBOOK_V2_WEB_DATABASE_URL: `postgresql://medbook_v2_local_web:${config.webPassword}@127.0.0.1:${config.port}/postgres`,
      MEDBOOK_V2_PUBLIC_DATABASE_URL: `postgresql://medbook_v2_local_public:${config.publicPassword}@127.0.0.1:${config.port}/postgres`,
      MEDBOOK_V2_EMAIL_MODE: 'preview', MEDBOOK_V2_PUBLIC_ORIGIN: 'http://127.0.0.1:3478',
      MEDBOOK_V2_ADMIN_FACTOR_KEY: config.adminFactorKey,
      MEDBOOK_V2_EVIDENCE_KEY: config.evidenceKey,
      MEDBOOK_V2_DEV_CLEAN_SHA256: config.devCleanSha256 || '',
      MEDBOOK_V2_EVIDENCE_DIR: path.join(root, 'evidence') },
  });
  console.log('V2 local URL: http://127.0.0.1:3478/signin');
  await new Promise(resolve => app.once('exit', resolve));
} finally {
  if (app && app.exitCode === null) app.kill();
  await db.stop().catch(() => {});
}
