import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtemp, readFile, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createServer } from 'node:net';
import test from 'node:test';
import EmbeddedPostgres from 'embedded-postgres';
import pg from 'pg';
import { register, verifyEmail, signIn, sessionUser, signOut, beginPasswordReset, resetPassword, AuthError } from '../lib/v2/auth.ts';
import { authPool, authTransaction } from '../lib/v2/runtime.ts';

test('V2 foundation constraints and default-deny access', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'medbook-v2-test-'));
  const probe = createServer();
  await new Promise((resolve, reject) => probe.once('error', reject).listen(0, '127.0.0.1', resolve));
  const port = probe.address().port;
  await new Promise(resolve => probe.close(resolve));
  const password = randomBytes(24).toString('hex');
  const db = new EmbeddedPostgres({ databaseDir: path.join(root, 'postgres'), user: 'medbook', password,
    port, persistent: true, autoRehydrateSymlinks: true, authMethod: 'scram-sha-256',
    initdbFlags: ['--encoding=UTF8', '--locale=C'], postgresFlags: ['-h', '127.0.0.1'],
    onLog: () => {}, onError: () => {} });
  let started = false;
  const client = new pg.Client({ connectionString: `postgresql://medbook:${password}@127.0.0.1:${port}/postgres` });
  try {
    await db.initialise();
    await db.start();
    started = true;
    await client.connect();
    await client.query(await readFile(new URL('../db/v2/001-foundation.sql', import.meta.url), 'utf8'));
    await client.query(await readFile(new URL('../db/v2/002-auth.sql', import.meta.url), 'utf8'));
    await client.query(await readFile(new URL('../db/v2/003-practitioner-profile.sql', import.meta.url), 'utf8'));
    await client.query(await readFile(new URL('../db/v2/004-service-drafts.sql', import.meta.url), 'utf8'));
    await client.query(await readFile(new URL('../db/v2/005-availability-drafts.sql', import.meta.url), 'utf8'));
    await client.query('CREATE ROLE medbook_v2_migration_owner NOLOGIN');
    await client.query('GRANT USAGE ON SCHEMA medbook_v2 TO medbook_v2_migration_owner');
    await client.query('ALTER TABLE medbook_v2.users OWNER TO medbook_v2_migration_owner');
    await client.query('ALTER TABLE medbook_v2.sessions OWNER TO medbook_v2_migration_owner');
    await client.query('ALTER FUNCTION medbook_v2.actor_id() OWNER TO medbook_v2_migration_owner');
    process.env.MEDBOOK_V2_AUTH_DATABASE_URL = `postgresql://medbook:${password}@127.0.0.1:${port}/postgres`;
    const tables = await client.query("SELECT count(*)::int AS n FROM pg_tables WHERE schemaname='medbook_v2'");
    assert.ok(tables.rows[0].n >= 15);
    const rls = await client.query("SELECT count(*)::int AS n FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='medbook_v2' AND c.relkind='r' AND c.relrowsecurity AND c.relforcerowsecurity");
    assert.equal(rls.rows[0].n, tables.rows[0].n);
    const user = (await client.query("INSERT INTO medbook_v2.users(email,name,password_hash) VALUES ('v2@example.test','Test Person','test-hash') RETURNING id")).rows[0].id;
    const profession = (await client.query("INSERT INTO medbook_v2.professions(slug,name) VALUES ('physio','Physiotherapy') RETURNING id")).rows[0].id;
    const practitioner = (await client.query('INSERT INTO medbook_v2.practitioner_workspaces(owner_user_id,slug,profession_id) VALUES ($1,$2,$3) RETURNING id',[user,'test-physio',profession])).rows[0].id;
    const service = (await client.query("INSERT INTO medbook_v2.services(practitioner_id,name,duration_minutes,fee_minor,currency) VALUES ($1,'Consultation',30,4000,'USD') RETURNING id",[practitioner])).rows[0].id;
    await client.query('INSERT INTO medbook_v2.patient_profiles(user_id) VALUES ($1)',[user]);
    const insert = (start, end, key=randomUUID()) => client.query("INSERT INTO medbook_v2.appointments(reference,practitioner_id,service_id,patient_user_id,starts_at,ends_at,status,fee_minor,currency,service_name,idempotency_key) VALUES ($1,$2,$3,$4,$5,$6,'confirmed',4000,'USD','Consultation',$7)",
      [randomUUID(),practitioner,service,user,start,end,key]);
    const firstKey = randomUUID();
    await insert('2027-01-05T08:00:00Z','2027-01-05T08:30:00Z',firstKey);
    await assert.rejects(insert('2027-01-05T08:15:00Z','2027-01-05T08:45:00Z'), { code: '23P01' });
    await insert('2027-01-05T08:30:00Z','2027-01-05T09:00:00Z');
    await assert.rejects(insert('2027-01-05T09:00:00Z','2027-01-05T09:30:00Z',firstKey), { code: '23505' });
    await client.query('CREATE ROLE medbook_v2_reader NOLOGIN');
    await client.query('GRANT USAGE ON SCHEMA medbook_v2 TO medbook_v2_reader');
    await client.query('GRANT SELECT ON medbook_v2.appointments TO medbook_v2_reader');
    await client.query('SET ROLE medbook_v2_reader');
    const denied = await client.query('SELECT count(*)::int AS n FROM medbook_v2.appointments');
    assert.equal(denied.rows[0].n, 0);
    await client.query('RESET ROLE');
    await client.query('SET ROLE medbook_v2_auth');
    await assert.rejects(register(client, { email: 'bad@example.test', name: 'Bad User', password: 'short', kind: 'patient', termsAccepted: false }));
    const signup = await register(client, { email: 'newpatient@example.test', name: 'New Patient', password: 'correct horse battery staple', kind: 'patient', termsAccepted: true });
    await assert.rejects(register(client, { email: signup.email, name: 'New Patient', password: 'correct horse battery staple', kind: 'patient', termsAccepted: true }), error => error instanceof AuthError && error.code === 'exists');
    assert.equal((await sessionUser(client, 'invalid')), null);
    await assert.rejects(signIn(client, signup.email, 'wrong password'), error => error instanceof AuthError && error.code === 'invalid');
    await assert.rejects(signIn(client, signup.email, 'correct horse battery staple'), error => error instanceof AuthError && error.code === 'unverified');
    await verifyEmail(client, signup.verificationToken);
    await assert.rejects(verifyEmail(client, signup.verificationToken), error => error instanceof AuthError && error.code === 'expired');
    const signedIn = await signIn(client, signup.email, 'correct horse battery staple');
    assert.equal((await sessionUser(client, signedIn.token)).id, signup.userId);
    const reset = await beginPasswordReset(client, signup.email);
    await resetPassword(client, reset.token, 'a new secure password 123');
    assert.equal(await sessionUser(client, signedIn.token), null);
    await assert.rejects(signIn(client, signup.email, 'correct horse battery staple'), error => error instanceof AuthError && error.code === 'invalid');
    const again = await signIn(client, signup.email, 'a new secure password 123');
    await signOut(client, again.token);
    assert.equal(await sessionUser(client, again.token), null);
    const practitionerSignup = await register(client, { email: 'pro@example.test', name: 'Pro Person', phone: '+263771234567', password: 'correct horse battery staple', kind: 'practitioner', termsAccepted: true });
    assert.equal((await client.query('SELECT count(*)::int AS n FROM medbook_v2.practitioner_workspaces WHERE owner_user_id=$1',[practitionerSignup.userId])).rows[0].n,1);
    await verifyEmail(client, practitionerSignup.verificationToken);
    const proSession = await signIn(client, practitionerSignup.email, 'correct horse battery staple');
    assert.equal((await sessionUser(client, proSession.token)).practitioner,true);
    await client.query('SET ROLE medbook_v2_web');
    await client.query("SELECT set_config('medbook.session_token',$1,false)",[proSession.token]);
    assert.equal((await client.query("UPDATE medbook_v2.practitioner_workspaces SET public_name='New Name',title='Physician' WHERE owner_user_id=medbook_v2.actor_id() RETURNING id")).rowCount,1);
    await assert.rejects(client.query("UPDATE medbook_v2.practitioner_workspaces SET publication_enabled=true WHERE owner_user_id=medbook_v2.actor_id()"), { code: '42501' });
    assert.equal((await client.query("UPDATE medbook_v2.practitioner_workspaces SET public_name='Changed' WHERE id=$1",[practitioner])).rowCount,0);
    const ownWorkspace = (await client.query('SELECT id FROM medbook_v2.practitioner_workspaces WHERE owner_user_id=medbook_v2.actor_id()')).rows[0].id;
    assert.equal((await client.query("INSERT INTO medbook_v2.services(practitioner_id,name,duration_minutes,fee_minor,currency) VALUES($1,'Draft visit',30,2500,'USD') RETURNING id",[ownWorkspace])).rowCount,1);
    await assert.rejects(client.query("INSERT INTO medbook_v2.services(practitioner_id,name,duration_minutes,fee_minor,currency) VALUES($1,'Intrusion',30,2500,'USD')",[practitioner]), { code: '42501' });
    assert.equal((await client.query("INSERT INTO medbook_v2.availability_rules(practitioner_id,weekday,starts_local,ends_local,timezone) VALUES($1,1,'09:00','17:00','Africa/Harare') RETURNING id",[ownWorkspace])).rowCount,1);
    await assert.rejects(client.query("INSERT INTO medbook_v2.availability_rules(practitioner_id,weekday,starts_local,ends_local,timezone) VALUES($1,2,'09:00','17:00','Africa/Harare')",[practitioner]), { code: '42501' });
    await client.query('RESET ROLE');
    await client.query('RESET ROLE');
    const other = (await client.query("INSERT INTO medbook_v2.users(email,name,password_hash) VALUES ('other@example.test','Other Person','test-hash') RETURNING id")).rows[0].id;
    await client.query('INSERT INTO medbook_v2.patient_profiles(user_id) VALUES ($1)',[other]);
    const token = randomBytes(32).toString('hex');
    await client.query("INSERT INTO medbook_v2.sessions(user_id,token_hash,expires_at) VALUES ($1,public.digest($2,'sha256'),now()+interval '1 day')",[user,token]);
    await client.query('SET ROLE medbook_v2_web');
    await client.query("SELECT set_config('medbook.session_token',$1,false)",[token]);
    assert.equal((await client.query('SELECT count(*)::int AS n FROM medbook_v2.users')).rows[0].n,1);
    await assert.rejects(client.query('SELECT password_hash FROM medbook_v2.users'), { code: '42501' });
    assert.equal((await client.query('SELECT count(*)::int AS n FROM medbook_v2.appointments')).rows[0].n,2);
    await client.query("SELECT set_config('medbook.session_token','wrong',false)");
    assert.equal((await client.query('SELECT count(*)::int AS n FROM medbook_v2.users')).rows[0].n,0);
    await client.query('RESET ROLE');
    for (let attempt = 0; attempt < 8; attempt++) {
      await assert.rejects(authTransaction(c => signIn(c, 'limited@example.test', 'wrong password')),
        error => error instanceof AuthError && error.code === 'invalid');
    }
    await assert.rejects(authTransaction(c => signIn(c, 'limited@example.test', 'wrong password')),
      error => error instanceof AuthError && error.code === 'limited');
    assert.equal((await client.query("SELECT attempts FROM medbook_v2.auth_attempts WHERE key_hash=public.digest('signin:limited@example.test','sha256')")).rows[0].attempts, 9);
  } finally {
    await authPool().end().catch(() => {});
    await client.end().catch(() => {});
    if (started) await db.stop();
    const actual = await realpath(root);
    assert.equal(path.dirname(actual), await realpath(tmpdir()));
    assert.match(path.basename(actual), /^medbook-v2-test-[a-zA-Z0-9]{6}$/);
    await rm(actual, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 });
  }
});
