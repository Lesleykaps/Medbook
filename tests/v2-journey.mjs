import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { readFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import pg from 'pg';
import { currentCode } from '../lib/v2/admin-factor.ts';
import { reconcileSubscriptions } from '../lib/v2/subscription.ts';

const origin = 'http://127.0.0.1:3478';
const root = path.resolve('.medbook/v2-preview');
const config = JSON.parse(await readFile(path.join(root,'config.json'),'utf8'));
const accounts = JSON.parse(await readFile(path.join(root,'test-accounts.json'),'utf8'));
const fixture = await readFile(path.join(root,'fictional-credential.pdf'));
const db = new pg.Client({ connectionString: `postgresql://medbook:${config.ownerPassword}@127.0.0.1:${config.port}/postgres` });
await db.connect();
const id = randomBytes(5).toString('hex');
const email = `journey-${id}@medbook.test`;
const publicName = `Dr Fictional Journey ${id}`;
const password = 'FictionalJourney!2026';
async function post(pathname, body, cookie) {
  const response = await fetch(`${origin}${pathname}`, { method: 'POST', redirect: 'manual',
    headers: { origin, ...(cookie ? { cookie } : {}), ...(body instanceof URLSearchParams ? { 'content-type': 'application/x-www-form-urlencoded' } : {}) }, body });
  return response;
}
async function mailedToken(address) {
  const directory = path.resolve('.medbook/v2-mail');
  const files = await readdir(directory);
  const matching = (await Promise.all(files.map(async name => ({
    body: await readFile(path.join(directory,name),'utf8'), mtime: (await stat(path.join(directory,name))).mtimeMs,
  })))).filter(file => file.body.startsWith(`To: ${address}\n`)).sort((a,b) => b.mtime - a.mtime);
  assert.ok(matching.length);
  return matching[0].body.match(/[?&]token=([^\s]+)/)?.[1];
}
function location(response, expected) {
  assert.equal(response.status,303);
  assert.equal(new URL(response.headers.get('location')).origin,origin,'form redirect stays on the submitted host');
  assert.ok(response.headers.get('location')?.includes(expected), response.headers.get('location'));
}
async function upload(cookie, bytes = fixture, expected = 'scanned=1') {
  const form = new FormData();
  form.set('evidence',new File([bytes],'fictional-credential.pdf',{type:'application/pdf'}));
  location(await post('/api/v2/verification/upload',form,cookie),expected);
}
try {
  let response = await fetch(origin);
  assert.equal(response.status,200);
  const home = await response.text();
  assert.match(home,/Find the right care, with confidence/);
  assert.match(home,/href="\/signin"/);
  assert.match(home,/href="\/register"/);
  assert.ok(home.includes('Dr Amara Moyo'));
  assert.ok(!home.includes('Dr Tariro Ncube'));
  location(await post('/api/v2/auth/register-practitioner',new URLSearchParams({
    name:publicName,email,password,phone:'+263700000000',terms:'on',
  })),'/verify-email');
  location(await post('/api/v2/auth/verify',new URLSearchParams({token:await mailedToken(email)})),'/signin');
  response = await post('/api/v2/auth/signin',new URLSearchParams({email,password}));
  location(response,'/v2/pro');
  const practitionerCookie = response.headers.get('set-cookie').split(';')[0];
  const category = (await db.query("SELECT id FROM medbook_v2.professions WHERE slug='general-practice'")).rows[0].id;
  location(await post('/api/v2/practitioner/profile',new URLSearchParams({
    publicName,title:'General practitioner',
    biography:'This is a fictional independent practitioner profile created for the isolated MedBook V2 journey test.',
  }),practitionerCookie),'saved=1');
  location(await post('/api/v2/practitioner/manage',new URLSearchParams({
    action:'settings',professionId:category,bookingNoticeHours:'24',cancellationNoticeHours:'24',acceptsNewPatients:'on',
    confirmationMode:'review',reviewWindowHours:'24',
  }),practitionerCookie),'saved=1');
  location(await post('/api/v2/practitioner/service',new URLSearchParams({
    name:'Consultation',description:'Fictional general visit',durationMinutes:'30',feeMajor:'30.00',currency:'USD',
  }),practitionerCookie),'service=1');
  const workspace = (await db.query('SELECT p.id FROM medbook_v2.practitioner_workspaces p JOIN medbook_v2.users u ON u.id=p.owner_user_id WHERE u.email=$1',[email])).rows[0].id;
  const service = (await db.query('SELECT id FROM medbook_v2.services WHERE practitioner_id=$1',[workspace])).rows[0].id;
  location(await post('/api/v2/practitioner/manage',new URLSearchParams({action:'service-active',id:service,active:'true'}),practitionerCookie),'saved=1');
  location(await post('/api/v2/practitioner/availability',new URLSearchParams({weekday:'2',startsLocal:'09:00',endsLocal:'17:00'}),practitionerCookie),'availability=1');
  location(await post('/api/v2/practitioner/manage',new URLSearchParams({action:'location-save',label:'Fictional consulting room',city:'Harare',address:'1 Fictional Avenue'}),practitionerCookie),'saved=1');
  await upload(practitionerCookie,Buffer.concat([fixture,Buffer.from('changed')]),'quarantined=1');
  location(await post('/api/v2/verification/submit',new URLSearchParams(),practitionerCookie),'error=incomplete');
  await upload(practitionerCookie);
  location(await post('/api/v2/verification/submit',new URLSearchParams(),practitionerCookie),'submitted=1');
  response = await fetch(`${origin}/v2/marketplace`);
  assert.ok(!(await response.text()).includes(publicName));
  for (const account of [accounts.administrator,accounts.patient])
    await db.query("UPDATE medbook_v2.auth_attempts SET window_start=now()-interval '16 minutes' WHERE key_hash=$1",
      [createHash('sha256').update(`signin:${account.email}`).digest()]);
  response = await post('/api/v2/auth/signin',new URLSearchParams({email:accounts.administrator.email,password:accounts.administrator.password}));
  location(response,'/v2/admin/challenge');
  const adminCookie = response.headers.get('set-cookie').split(';')[0];
  const unverifiedReview = await post('/api/v2/verification/review',new URLSearchParams({applicationId:(await db.query('SELECT id FROM medbook_v2.verification_applications WHERE practitioner_id=$1 ORDER BY version DESC LIMIT 1',[workspace])).rows[0].id,decision:'approved',note:'No MFA yet'}),adminCookie);
  location(unverifiedReview,'error=mfa');
  location(await post('/api/v2/verification/mfa',new URLSearchParams({code:'000000'}),adminCookie),'error=invalid');
  const lastStep = Number((await db.query('SELECT last_totp_step FROM medbook_v2.admin_factors WHERE user_id=(SELECT id FROM medbook_v2.users WHERE email=$1)',[accounts.administrator.email])).rows[0].last_totp_step);
  while (Math.floor(Date.now()/30000) <= lastStep) await new Promise(resolve => setTimeout(resolve,250));
  location(await post('/api/v2/verification/mfa',new URLSearchParams({code:currentCode(accounts.administrator.authenticatorSecret)}),adminCookie),'/v2/admin');
  location(await post('/api/v2/billing/configure',new URLSearchParams({
    instructions:'Fictional offline transfer instructions used only by the isolated MedBook V2 journey test.'
  }),adminCookie),'saved=1');
  let app = (await db.query('SELECT id,version FROM medbook_v2.verification_applications WHERE practitioner_id=$1 ORDER BY version DESC LIMIT 1',[workspace])).rows[0];
  location(await post('/api/v2/verification/review',new URLSearchParams({applicationId:app.id,decision:'changes_requested',note:'Please upload an updated fictional credential.'}),adminCookie),'reviewed=1');
  location(await post('/api/v2/verification/revise',new URLSearchParams(),practitionerCookie),'revised=1');
  location(await post('/api/v2/verification/submit',new URLSearchParams(),practitionerCookie),'error=incomplete');
  await upload(practitionerCookie);
  location(await post('/api/v2/verification/submit',new URLSearchParams(),practitionerCookie),'submitted=1');
  app = (await db.query('SELECT id,version FROM medbook_v2.verification_applications WHERE practitioner_id=$1 ORDER BY version DESC LIMIT 1',[workspace])).rows[0];
  assert.equal(app.version,2);
  location(await post('/api/v2/verification/review',new URLSearchParams({applicationId:app.id,decision:'approved',note:'Attempted before examining evidence.'}),adminCookie),'error=incomplete');
  const evidenceId = (await db.query('SELECT id FROM medbook_v2.credential_evidence WHERE application_id=$1',[app.id])).rows[0].id;
  response = await fetch(`${origin}/api/v2/verification/evidence/${evidenceId}`,{headers:{cookie:adminCookie,'sec-fetch-site':'same-origin'}});
  assert.equal(response.status,200);
  assert.ok((await response.arrayBuffer()).byteLength > 100);
  location(await post('/api/v2/verification/review',new URLSearchParams({applicationId:app.id,decision:'approved',note:'Fictional credential accepted for isolated development.'}),adminCookie),'reviewed=1');
  response = await fetch(`${origin}/v2/marketplace`);
  assert.ok(!(await response.text()).includes(publicName));
  location(await post('/api/v2/verification/publish',new URLSearchParams({enabled:'true'}),practitionerCookie),'published=1');
  response = await fetch(`${origin}/v2/marketplace`);
  assert.ok((await response.text()).includes(publicName));
  const trialStart = (await db.query('SELECT trial_started_at FROM medbook_v2.subscriptions WHERE practitioner_id=$1',[workspace])).rows[0].trial_started_at;
  location(await post('/api/v2/verification/publish',new URLSearchParams({enabled:'false'}),practitionerCookie),'published=1');
  response = await fetch(`${origin}/v2/marketplace`);
  assert.ok(!(await response.text()).includes(publicName));
  location(await post('/api/v2/verification/publish',new URLSearchParams({enabled:'true'}),practitionerCookie),'published=1');
  assert.equal((await db.query('SELECT trial_started_at FROM medbook_v2.subscriptions WHERE practitioner_id=$1',[workspace])).rows[0].trial_started_at.toISOString(),trialStart.toISOString());
  location(await post('/api/v2/practitioner/manage',new URLSearchParams({action:'service-active',id:service,active:'false'}),practitionerCookie),'saved=1');
  response = await fetch(`${origin}/v2/marketplace`);
  assert.ok(!(await response.text()).includes(publicName));
  location(await post('/api/v2/practitioner/manage',new URLSearchParams({action:'service-active',id:service,active:'true'}),practitionerCookie),'saved=1');
  const slug=(await db.query('SELECT slug FROM medbook_v2.practitioner_workspaces WHERE id=$1',[workspace])).rows[0].slug;
  let bookingDay;
  for (let offset=3;offset<21;offset++) {
    const day=new Date(Date.now()+offset*86400000);
    if (day.getUTCDay()===2) { bookingDay=day.toISOString().slice(0,10); break; }
  }
  const slotPath=`/api/v2/booking/slots?slug=${slug}&service=${service}&day=${bookingDay}`;
  let slots=await fetch(`${origin}${slotPath}`);
  assert.equal(slots.status,200);
  const firstSlot=(await slots.json()).slots[0];
  assert.ok(firstSlot);
  response=await post('/api/v2/auth/signin',new URLSearchParams({email:accounts.patient.email,password:accounts.patient.password}));
  location(response,'/v2/patient');
  const patientCookie=response.headers.get('set-cookie').split(';')[0];
  response=await post('/api/v2/booking/create',new URLSearchParams({slug,serviceId:service,startsAt:firstSlot.startsAt,idempotencyKey:randomUUID()}),patientCookie);
  assert.equal(response.status,303);
  const reference=new URL(response.headers.get('location')).pathname.split('/').at(-1);
  assert.match(reference,/^MBV2-/);
  location(await post('/api/v2/booking/accept',new URLSearchParams({reference}),practitionerCookie),'updated=confirmed');
  assert.match(await (await fetch(`${origin}/v2/patient/appointments/${reference}`,{headers:{cookie:patientCookie}})).text(),/confirmed/);
  await db.query("UPDATE medbook_v2.subscriptions SET trial_started_at=now()-interval '15 days',trial_ends_at=now()-interval '1 day' WHERE practitioner_id=$1",[workspace]);
  assert.equal((await fetch(`${origin}${slotPath}`)).status,404,'new booking blocked before worker runs');
  assert.equal((await fetch(`${origin}/v2/pro/appointments/${reference}`,{headers:{cookie:practitionerCookie}})).status,200);
  await db.query('BEGIN');
  await reconcileSubscriptions(db,new Date(),[workspace]);
  await db.query('COMMIT');
  const invoice=(await db.query("SELECT id FROM medbook_v2.subscription_invoices WHERE practitioner_id=$1 AND status='outstanding'",[workspace])).rows[0].id;
  location(await post('/api/v2/billing/submit',new URLSearchParams({invoiceId:invoice,reference:`FICTIONAL-${id}`}),practitionerCookie),'saved=1');
  const submission=(await db.query('SELECT id FROM medbook_v2.payment_submissions WHERE invoice_id=$1',[invoice])).rows[0].id;
  location(await post('/api/v2/billing/review',new URLSearchParams({submissionId:submission,decision:'approved',note:'Fictional payment independently verified in isolated integration test.',verifiedExternally:'on'}),adminCookie),'saved=1');
  assert.equal((await fetch(`${origin}${slotPath}`)).status,200,'eligible booking restored');
  assert.equal((await db.query('SELECT count(*)::int AS n FROM medbook_v2.subscription_receipts WHERE invoice_id=$1',[invoice])).rows[0].n,1);
  await db.query('UPDATE medbook_v2.practitioner_workspaces SET publication_enabled=false WHERE id=$1',[workspace]);
  console.log('Integrated fictional registration → onboarding → verification → trial → patient booking → expiry → manual payment → restored publication passed');
} finally { await db.end(); }
