import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { currentCode } from '../lib/v2/admin-factor.ts';
import { hashPassword } from '../lib/v2/auth.ts';
import { reconcileSubscriptions } from '../lib/v2/subscription.ts';

const origin = 'http://127.0.0.1:3478';
const config = JSON.parse(await readFile('.medbook/v2-preview/config.json','utf8'));
const accounts = JSON.parse(await readFile('.medbook/v2-preview/test-accounts.json','utf8'));
const db = new pg.Client({host:'127.0.0.1',port:config.port,user:'medbook',password:config.ownerPassword,database:'postgres'});
await db.connect();
const post = (route,fields,cookie) => fetch(`${origin}/api/v2/${route}`,{method:'POST',redirect:'manual',
  headers:{origin,'content-type':'application/x-www-form-urlencoded',...(cookie?{cookie}:{})},body:new URLSearchParams(fields)});
const get = (route,cookie) => fetch(`${origin}${route}`,{redirect:'manual',headers:cookie?{cookie}:{}});
const nextMonday = () => { const day = new Date(Date.now()+8*86400000); while (day.getUTCDay()!==1) day.setUTCDate(day.getUTCDate()+1); return day.toISOString().slice(0,10); };
async function login(email,password) {
  const response = await post('auth/signin',{email,password});
  assert.equal(response.status,303);
  const cookie=response.headers.get('set-cookie');
  assert.ok(cookie,`Sign-in for ${email} did not issue a session: ${response.headers.get('location')}`);
  return cookie.split(';')[0];
}
try {
  const fixture = randomUUID();
  const email = `billing-${fixture}@medbook.test`;
  const password = 'FictionalBilling!2026';
  const slug = `billing-fixture-${fixture.slice(0,8)}`;
  const owner = (await db.query('INSERT INTO medbook_v2.users(email,name,password_hash,email_verified_at) VALUES($1,$2,$3,now()) RETURNING id',
    [email,'Dr Billing Fixture',await hashPassword(password)])).rows[0].id;
  const profession = (await db.query("SELECT id FROM medbook_v2.professions WHERE slug='general-practice'")).rows[0].id;
  const practitioner = (await db.query(`INSERT INTO medbook_v2.practitioner_workspaces(owner_user_id,slug,public_name,title,biography,
    profession_id,verification_status,publication_enabled) VALUES($1,$2,'Dr Billing Fixture','General practitioner',
    'Fictional independent practitioner for isolated manual subscription payment testing only.',
    $3,'approved',true) RETURNING id`,[owner,slug,profession])).rows[0].id;
  const service = (await db.query(`INSERT INTO medbook_v2.services(practitioner_id,name,duration_minutes,fee_minor,currency,active)
    VALUES($1,'Fictional consultation',30,4000,'USD',true) RETURNING id`,[practitioner])).rows[0].id;
  await db.query("INSERT INTO medbook_v2.availability_rules(practitioner_id,weekday,starts_local,ends_local) VALUES($1,1,'09:00','16:00')",[practitioner]);
  await db.query("INSERT INTO medbook_v2.locations(practitioner_id,label,city,address) VALUES($1,'Fictional billing room','Harare','3 Fictional Avenue')",[practitioner]);
  await db.query(`INSERT INTO medbook_v2.subscriptions(practitioner_id,status,trial_started_at,trial_ends_at)
    VALUES($1,'trial_active',now()-interval '13 days',now()+interval '1 day')`,[practitioner]);
  const pro = await login(email,password);
  // This shared fictional admin is used repeatedly in the persistent local preview.
  for (const account of [accounts.administrator,accounts.patient])
    await db.query("UPDATE medbook_v2.auth_attempts SET window_start=now()-interval '16 minutes' WHERE key_hash=$1",
      [createHash('sha256').update(`signin:${account.email}`).digest()]);
  const admin = await login(accounts.administrator.email,accounts.administrator.password);
  const patient = await login(accounts.patient.email,accounts.patient.password);
  const day = nextMonday();
  const adminId = (await db.query('SELECT id FROM medbook_v2.users WHERE email=$1',[accounts.administrator.email])).rows[0].id;
  await db.query('UPDATE medbook_v2.admin_factors SET last_totp_step=-1 WHERE user_id=$1',[adminId]);
  let response = await post('verification/mfa',{code:currentCode(accounts.administrator.authenticatorSecret)},admin);
  assert.equal(response.status,303);
  const before = await get(`/api/v2/booking/slots?slug=${slug}&service=${service}&day=${day}`);
  assert.equal(before.status,200);
  const oldReference = `MBV2-KEEP-${fixture.slice(0,8).toUpperCase()}`;
  const patientId = (await db.query('SELECT id FROM medbook_v2.users WHERE email=$1',[accounts.patient.email])).rows[0].id;
  await db.query(`INSERT INTO medbook_v2.appointments(reference,practitioner_id,service_id,patient_user_id,starts_at,ends_at,
    status,fee_minor,currency,service_name,idempotency_key) VALUES($1,$2,$3,$4,now()+interval '30 days',now()+interval '30 days 30 minutes',
    'confirmed',4000,'USD','Fictional consultation',$5)`,[oldReference,practitioner,service,patientId,randomUUID()]);
  await db.query('BEGIN');
  await reconcileSubscriptions(db,new Date(Date.now()+2*86400000),[practitioner]);
  await db.query('COMMIT');
  assert.equal((await db.query('SELECT status FROM medbook_v2.subscriptions WHERE practitioner_id=$1',[practitioner])).rows[0].status,'expired');
  assert.equal((await get(`/api/v2/booking/slots?slug=${slug}&service=${service}&day=${day}`)).status,404);
  assert.equal((await get(`/v2/pro/appointments/${oldReference}`,pro)).status,200);
  const invoice = (await db.query("SELECT id,status FROM medbook_v2.subscription_invoices WHERE practitioner_id=$1",[practitioner])).rows[0];
  assert.equal(invoice.status,'outstanding');
  response = await post('billing/configure',{instructions:'Fictional development payment instructions only. Do not send real funds.'},patient);
  assert.match(response.headers.get('location'),/error=mfa/);
  response = await post('billing/configure',{instructions:'Fictional development payment instructions only. Do not send real funds.'},admin);
  assert.match(response.headers.get('location'),/saved=1/);
  response = await post('billing/submit',{invoiceId:invoice.id,reference:`FICTIONAL-${fixture.slice(0,8)}`},patient);
  assert.match(response.headers.get('location'),/error=denied/);
  const invalidProof = new FormData();
  invalidProof.set('invoiceId',invoice.id); invalidProof.set('reference',`FICTIONAL-BAD-${fixture.slice(0,8)}`);
  invalidProof.set('proof',new File([Buffer.from('untrusted text, not an image or PDF')],'fake.pdf',{type:'application/pdf'}));
  response = await fetch(`${origin}/api/v2/billing/submit`,{method:'POST',redirect:'manual',headers:{origin,cookie:pro},body:invalidProof});
  assert.match(response.headers.get('location'),/error=invalid/);
  response = await post('billing/submit',{invoiceId:invoice.id,reference:`FICTIONAL-${fixture.slice(0,8)}`},pro);
  assert.match(response.headers.get('location'),/saved=1&kind=payment/);
  const paymentReturn = new URL(response.headers.get('location'));
  assert.match(await (await get(paymentReturn.pathname+paymentReturn.search,pro)).text(),/Payment submitted for verification/);
  const first = (await db.query('SELECT id FROM medbook_v2.payment_submissions WHERE invoice_id=$1 ORDER BY submitted_at LIMIT 1',[invoice.id])).rows[0].id;
  response = await post('billing/review',{submissionId:first,decision:'approved',note:'No independent confirmation.',verifiedExternally:''},admin);
  assert.match(response.headers.get('location'),/error=invalid/);
  response = await post('billing/review',{submissionId:first,decision:'rejected',note:'Fictional reference could not be matched.'},admin);
  assert.match(response.headers.get('location'),/saved=1/);
  assert.match(await (await get('/v2/pro/subscription',pro)).text(),/A payment was rejected for an outstanding invoice/);
  assert.equal((await db.query('SELECT status FROM medbook_v2.subscriptions WHERE practitioner_id=$1',[practitioner])).rows[0].status,'expired');
  const unscanned = new FormData();
  unscanned.set('invoiceId',invoice.id); unscanned.set('reference',`FICTIONAL-QUARANTINE-${fixture.slice(0,8)}`);
  unscanned.set('proof',new File([Buffer.concat([await readFile('.medbook/v2-preview/fictional-credential.pdf'),Buffer.from('\n% unscanned')])],
    'unscanned-proof.pdf',{type:'application/pdf'}));
  response = await fetch(`${origin}/api/v2/billing/submit`,{method:'POST',redirect:'manual',headers:{origin,cookie:pro},body:unscanned});
  assert.match(response.headers.get('location'),/saved=1/);
  const quarantined = (await db.query("SELECT id,proof_scan_status FROM medbook_v2.payment_submissions WHERE invoice_id=$1 AND status='submitted'",[invoice.id])).rows[0];
  assert.equal(quarantined.proof_scan_status,'quarantined');
  assert.equal((await get(`/api/v2/billing/proof/${quarantined.id}`,admin)).status,404);
  response = await post('billing/review',{submissionId:quarantined.id,decision:'approved',note:'Fictional payment independently verified.',verifiedExternally:'on'},admin);
  assert.match(response.headers.get('location'),/error=proof_pending/);
  response = await post('billing/review',{submissionId:quarantined.id,decision:'rejected',note:'Unscanned proof cannot be reviewed.'},admin);
  assert.match(response.headers.get('location'),/saved=1/);
  const proof = new FormData();
  proof.set('invoiceId',invoice.id); proof.set('reference',`FICTIONAL-RETRY-${fixture.slice(0,8)}`);
  proof.set('proof',new File([await readFile('.medbook/v2-preview/fictional-credential.pdf')],'fictional-proof.pdf',{type:'application/pdf'}));
  response = await fetch(`${origin}/api/v2/billing/submit`,{method:'POST',redirect:'manual',headers:{origin,cookie:pro},body:proof});
  assert.match(response.headers.get('location'),/saved=1/);
  const second = (await db.query("SELECT id FROM medbook_v2.payment_submissions WHERE invoice_id=$1 AND status='submitted'",[invoice.id])).rows[0].id;
  assert.equal((await get(`/api/v2/billing/proof/${second}`,patient)).status,403);
  const adminProof = await get(`/api/v2/billing/proof/${second}`,admin);
  assert.equal(adminProof.status,200);
  assert.ok((await adminProof.arrayBuffer()).byteLength>100);
  response = await post('billing/review',{submissionId:second,decision:'approved',note:'Fictional payment independently verified in isolated test.',verifiedExternally:'on'},patient);
  assert.match(response.headers.get('location'),/error=mfa/);
  response = await post('billing/review',{submissionId:second,decision:'approved',note:'Fictional payment independently verified in isolated test.',verifiedExternally:'on'},admin);
  assert.match(response.headers.get('location'),/saved=1/);
  response = await post('billing/review',{submissionId:second,decision:'approved',note:'Duplicate attempt blocked in isolated test.',verifiedExternally:'on'},admin);
  assert.match(response.headers.get('location'),/error=conflict/);
  const paid = (await db.query('SELECT status,period_ends_at,trial_started_at FROM medbook_v2.subscriptions WHERE practitioner_id=$1',[practitioner])).rows[0];
  assert.equal(paid.status,'active'); assert.ok(paid.period_ends_at>new Date()); assert.ok(paid.trial_started_at);
  assert.doesNotMatch(await (await get('/v2/pro/subscription',pro)).text(),/A payment was rejected for an outstanding invoice/);
  assert.equal((await get(`/api/v2/booking/slots?slug=${slug}&service=${service}&day=${day}`)).status,200);
  const receipt = (await db.query('SELECT id FROM medbook_v2.subscription_receipts WHERE invoice_id=$1',[invoice.id])).rows[0].id;
  assert.equal((await get(`/v2/pro/subscription/receipts/${receipt}`,pro)).status,200);
  assert.equal((await get(`/v2/pro/subscription/receipts/${receipt}`,patient)).status,307);
  const firstEnd = paid.period_ends_at;
  await db.query('BEGIN');
  await reconcileSubscriptions(db,new Date(firstEnd.getTime()-5*86400000),[practitioner]);
  await db.query('COMMIT');
  const renewal = (await db.query("SELECT id FROM medbook_v2.subscription_invoices WHERE practitioner_id=$1 AND status='outstanding' ORDER BY cycle_key DESC LIMIT 1",[practitioner])).rows[0].id;
  response = await post('billing/adjust-invoice',{invoiceId:renewal,adjustment:'void',note:'Fictional invoice voided for isolated correction test.'},patient);
  assert.match(response.headers.get('location'),/error=mfa/);
  response = await post('billing/adjust-invoice',{invoiceId:renewal,adjustment:'void',note:'Fictional invoice voided for isolated correction test.'},admin);
  assert.match(response.headers.get('location'),/saved=1/);
  response = await post('billing/submit',{invoiceId:renewal,reference:`FICTIONAL-VOID-${fixture.slice(0,8)}`},pro);
  assert.match(response.headers.get('location'),/error=denied/);
  response = await post('billing/adjust-invoice',{invoiceId:renewal,adjustment:'reopen',note:'Fictional invoice reopened after isolated correction test.'},admin);
  assert.match(response.headers.get('location'),/saved=1/);
  response = await post('billing/submit',{invoiceId:renewal,reference:`FICTIONAL-RENEW-${fixture.slice(0,8)}`},pro);
  assert.match(response.headers.get('location'),/saved=1/);
  const renewalSubmission = (await db.query("SELECT id FROM medbook_v2.payment_submissions WHERE invoice_id=$1",[renewal])).rows[0].id;
  response = await post('billing/review',{submissionId:renewalSubmission,decision:'approved',note:'Fictional renewal verified in isolated test.',verifiedExternally:'on'},admin);
  assert.match(response.headers.get('location'),/saved=1/);
  const renewed = (await db.query('SELECT period_ends_at FROM medbook_v2.subscriptions WHERE practitioner_id=$1',[practitioner])).rows[0].period_ends_at;
  assert.ok(renewed>firstEnd);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM medbook_v2.subscription_receipts WHERE invoice_id IN ($1,$2)',[invoice.id,renewal])).rows[0].n,2);
  await db.query("UPDATE medbook_v2.subscriptions SET period_ends_at=now()-interval '1 day' WHERE practitioner_id=$1",[practitioner]);
  assert.equal((await get(`/api/v2/booking/slots?slug=${slug}&service=${service}&day=${day}`)).status,404,'delayed worker cannot leave access open');
  assert.equal((await get(`/v2/pro/appointments/${oldReference}`,pro)).status,200);
  await db.query('UPDATE medbook_v2.subscriptions SET period_ends_at=$2 WHERE practitioner_id=$1',[practitioner,renewed]);
  await db.query('UPDATE medbook_v2.practitioner_workspaces SET suspended_at=now() WHERE id=$1',[practitioner]);
  assert.equal((await get(`/api/v2/booking/slots?slug=${slug}&service=${service}&day=${day}`)).status,404);
  await db.query('UPDATE medbook_v2.practitioner_workspaces SET publication_enabled=false WHERE id=$1',[practitioner]);
  console.log('Controlled-clock trial expiry, invoice, rejection, MFA approval, receipt, restored booking and suspension gates passed');
} finally { await db.end(); }
