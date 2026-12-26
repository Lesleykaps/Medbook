import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import pg from 'pg';

const connectionString = process.env.MEDBOOK_V2_OWNER_DATABASE_URL;
if (!connectionString) throw new Error('V2 owner database URL is required');
const execute = process.argv.includes('--execute');
if (process.argv.slice(2).some(arg => arg !== '--execute')) throw new Error('Only --execute is supported');
const folder = new URL('../db/v2/',import.meta.url);
const files = (await readdir(folder)).filter(name=>/^\d{3}-.*\.sql$/.test(name)).sort();
const client = new pg.Client({connectionString});
await client.connect();
try {
  if (execute) await client.query("SELECT pg_advisory_lock(hashtext('medbook_v2_migrations'))");
  const state = await client.query(`SELECT to_regclass('medbook_v2._migrations') IS NOT NULL AS ledger,
    to_regclass('medbook_v2.users') IS NOT NULL AS users`);
  if (!state.rows[0].ledger && state.rows[0].users)
    throw new Error('V2 tables exist without the production migration ledger; resolve ownership before applying migrations');
  const applied = new Map();
  if (state.rows[0].ledger) {
    for (const row of (await client.query('SELECT name,sha256 FROM medbook_v2._migrations')).rows)
      applied.set(row.name,row.sha256);
  }
  let pending = 0;
  for (const name of files) {
    const sql = await readFile(new URL(name,folder),'utf8');
    const sha256 = createHash('sha256').update(sql).digest('hex');
    if (applied.has(name)) {
      if (applied.get(name)!==sha256) throw new Error(`Applied migration changed: ${name}`);
      continue;
    }
    pending++;
    if (!execute) { console.log(`Pending V2 migration: ${name}`); continue; }
    await client.query('BEGIN');
    try {
      await client.query(sql);
      if (name===files[0] && !state.rows[0].ledger)
        await client.query(`CREATE TABLE medbook_v2._migrations (
          name text PRIMARY KEY, sha256 text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())`);
      await client.query('INSERT INTO medbook_v2._migrations(name,sha256) VALUES($1,$2)',[name,sha256]);
      await client.query('COMMIT');
      console.log(`Applied V2 migration: ${name}`);
    } catch (error) { await client.query('ROLLBACK'); throw error; }
  }
  console.log(execute ? `V2 migrations applied: ${pending}` : `V2 migrations pending: ${pending}`);
} finally {
  if (execute) await client.query("SELECT pg_advisory_unlock(hashtext('medbook_v2_migrations'))").catch(()=>{});
  await client.end();
}
