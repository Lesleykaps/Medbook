import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdtemp, realpath, readdir, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';
import pg from 'pg';

const root = await mkdtemp(path.join(tmpdir(),'medbook-v2-migrate-'));
const probe = createServer();
await new Promise(resolve=>probe.listen(0,'127.0.0.1',resolve));
const port = probe.address().port;
await new Promise(resolve=>probe.close(resolve));
const password = randomBytes(24).toString('hex');
const migrationCount = (await readdir('db/v2')).filter(name => name.endsWith('.sql')).length;
const database = new EmbeddedPostgres({databaseDir:path.join(root,'postgres'),user:'medbook',password,port,
  persistent:true,autoRehydrateSymlinks:true,authMethod:'scram-sha-256',initdbFlags:['--encoding=UTF8','--locale=C'],
  postgresFlags:['-h','127.0.0.1'],onLog:()=>{},onError:()=>{}});
const connectionString = `postgresql://medbook:${password}@127.0.0.1:${port}/postgres`;
const run = (...args) => spawnSync(process.execPath,['scripts/v2-migrate.mjs',...args],{encoding:'utf8',
  env:{...process.env,MEDBOOK_V2_OWNER_DATABASE_URL:connectionString},timeout:120000});
let started = false;
try {
  await database.initialise(); await database.start(); started = true;
  let result = run();
  assert.equal(result.status,0,result.stderr);
  assert.match(result.stdout,new RegExp(`V2 migrations pending: ${migrationCount}`));
  result = run('--execute');
  assert.equal(result.status,0,result.stderr);
  assert.match(result.stdout,new RegExp(`V2 migrations applied: ${migrationCount}`));
  result = run();
  assert.equal(result.status,0,result.stderr);
  assert.match(result.stdout,/V2 migrations pending: 0/);
  const client = new pg.Client({connectionString}); await client.connect();
  try {
    assert.equal((await client.query('SELECT count(*)::int AS count FROM medbook_v2._migrations')).rows[0].count,migrationCount);
    await client.query("UPDATE medbook_v2._migrations SET sha256='tampered' WHERE name='025-email-delivery-events.sql'");
    result = run();
    assert.notEqual(result.status,0);
    assert.match(result.stderr,/Applied migration changed/);
  } finally { await client.end(); }
  console.log('Verified V2-only migration plan, apply, idempotence and drift denial on disposable PostgreSQL');
} finally {
  if (started) await database.stop();
  const actual = await realpath(root);
  assert.equal(path.dirname(actual),await realpath(tmpdir()));
  await rm(actual,{recursive:true,force:true,maxRetries:10,retryDelay:150});
}
