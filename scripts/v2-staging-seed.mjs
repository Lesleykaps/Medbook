import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import pg from 'pg';
import { hashPassword } from '../lib/v2/auth.ts';
import { newFactorSecret, sealFactor } from '../lib/v2/admin-factor.ts';

// Fictional accounts only. Configuration arrives on stdin to avoid URLs and keys
// in command arguments, shell history and process listings.
let input = '';
for await (const chunk of process.stdin) {
  input += chunk;
  if (input.length > 8192) throw new Error('Staging seed input is too large');
}
const { ownerUrl, factorKey } = JSON.parse(input);
if (typeof ownerUrl !== 'string' || typeof factorKey !== 'string' || !/^[a-f0-9]{64}$/i.test(factorKey))
  throw new Error('A staging owner URL and factor key are required');
process.env.MEDBOOK_V2_ADMIN_FACTOR_KEY = factorKey;
const output = path.resolve('.medbook/v2-staging/test-accounts.json');
if (existsSync(output)) throw new Error('Staging accounts file already exists; refusing to reseed');

const client = new pg.Client({ connectionString: ownerUrl });
await client.connect();
try {
  const state = (await client.query(`SELECT current_database() AS db,
    (SELECT count(*)::int FROM information_schema.tables WHERE table_schema='public') AS public_tables,
    (SELECT count(*)::int FROM medbook_v2._migrations) AS migrations,
    (SELECT count(*)::int FROM medbook_v2.users) AS users`)).rows[0];
  if (state.db !== 'medbook_v2_staging' || state.public_tables !== 0 || state.migrations !== 27 || state.users !== 0)
    throw new Error('Expected a new, isolated, fully migrated V2 staging database');
  const password = randomBytes(24).toString('base64url');
  const secret = newFactorSecret();
  const accounts = {
    patient: { email: 'patient.staging@medbook.test', password },
    practitioner: { email: 'practitioner.staging@medbook.test', password },
    administrator: { email: 'admin.staging@medbook.test', password, authenticatorSecret: secret },
  };
  await client.query('BEGIN');
  try {
    const userIds = {};
    for (const [kind, account] of Object.entries(accounts)) {
      const name = { patient:'Fictional Staging Patient', practitioner:'Dr Fictional Staging',
        administrator:'Fictional Staging Administrator' }[kind];
      userIds[kind] = (await client.query(`INSERT INTO medbook_v2.users(email,name,password_hash,email_verified_at,terms_accepted_at)
        VALUES($1,$2,$3,now(),now()) RETURNING id`,[account.email,name,await hashPassword(password)])).rows[0].id;
    }
    await client.query('INSERT INTO medbook_v2.patient_profiles(user_id) VALUES($1)',[userIds.patient]);
    await client.query('INSERT INTO medbook_v2.admin_factors(user_id,secret_encrypted) VALUES($1,$2)',
      [userIds.administrator,sealFactor(secret,userIds.administrator)]);
    for (const permission of ['verification','finance','support','security','operations'])
      await client.query('INSERT INTO medbook_v2.platform_grants(user_id,permission) VALUES($1,$2)',[userIds.administrator,permission]);
    const profession = (await client.query("SELECT id FROM medbook_v2.professions WHERE slug='general-practice'")).rows[0]?.id;
    if (!profession) throw new Error('General practice category is missing');
    const practitioner = (await client.query(`INSERT INTO medbook_v2.practitioner_workspaces
      (owner_user_id,slug,profession_id,public_name,title,biography,verification_status,publication_enabled)
      VALUES($1,'staging-dr-fictional',$2,'Dr Fictional Staging','General practitioner',
      'Fictional independent practitioner for protected MedBook V2 staging acceptance only. No real clinical service is offered.',
      'approved',true) RETURNING id`,[userIds.practitioner,profession])).rows[0].id;
    await client.query(`INSERT INTO medbook_v2.services(practitioner_id,name,description,duration_minutes,fee_minor,currency,active)
      VALUES($1,'Fictional consultation','Staging demonstration only',30,4000,'USD',true)`,[practitioner]);
    await client.query(`INSERT INTO medbook_v2.locations(practitioner_id,label,city,address)
      VALUES($1,'Fictional consulting room','Harare','1 Fictional Avenue')`,[practitioner]);
    await client.query(`INSERT INTO medbook_v2.availability_rules(practitioner_id,weekday,starts_local,ends_local)
      VALUES($1,1,'09:00','16:00'),($1,2,'09:00','16:00')`,[practitioner]);
    await client.query(`INSERT INTO medbook_v2.subscriptions(practitioner_id,status,trial_started_at,trial_ends_at)
      VALUES($1,'trial_active',now(),now()+interval '14 days')`,[practitioner]);
    await client.query('COMMIT');
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  await mkdir(path.dirname(output),{recursive:true,mode:0o700});
  await writeFile(output,JSON.stringify(accounts,null,2),{flag:'wx',mode:0o600});
  console.log(`Isolated fictional staging accounts saved to ${output}`);
} finally { await client.end(); }
