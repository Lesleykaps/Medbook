import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import pg from 'pg';
import { currentCode } from '../lib/v2/admin-factor.ts';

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
  assert.match(home,/Find care that fits your life/);
  assert.match(home,/href="\/signin"/);
  assert.match(home,/href="\/register"/);
  assert.ok(home.includes('Dr Amara Moyo'));
  assert.ok(!home.includes('Dr Tariro Ncube'));
  location(await post('/api/v2/auth/register-practitioner',new URLSearchParams({
    name:publicName,email,password,phone:'+263700000000',terms:'on',
  })),'/verify-email');
  location(await post('/api/v2/auth/verify',new URLSearchParams({token:await mailedToken(email)})),'/signin');
  response = await post('/api/v2/auth/signin',new URLSearchParams({email,password}));
  location(response,'/v2/account');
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
  await upload(practitionerCookie,Buffer.concat([fixture,Buffer.from('changed')]),'quarantined=1');
  location(await post('/api/v2/verification/submit',new URLSearchParams(),practitionerCookie),'error=incomplete');
  await upload(practitionerCookie);
  location(await post('/api/v2/verification/submit',new URLSearchParams(),practitionerCookie),'submitted=1');
  response = await fetch(`${origin}/v2/marketplace`);
  assert.ok(!(await response.text()).includes(publicName));
  response = await post('/api/v2/auth/signin',new URLSearchParams({email:accounts.administrator.email,password:accounts.administrator.password}));
  location(response,'/v2/account');
  const adminCookie = response.headers.get('set-cookie').split(';')[0];
  const unverifiedReview = await post('/api/v2/verification/review',new URLSearchParams({applicationId:(await db.query('SELECT id FROM medbook_v2.verification_applications WHERE practitioner_id=$1 ORDER BY version DESC LIMIT 1',[workspace])).rows[0].id,decision:'approved',note:'No MFA yet'}),adminCookie);
  location(unverifiedReview,'error=mfa');
  location(await post('/api/v2/verification/mfa',new URLSearchParams({code:'000000'}),adminCookie),'error=invalid');
  const lastStep = Number((await db.query('SELECT last_totp_step FROM medbook_v2.admin_factors WHERE user_id=(SELECT id FROM medbook_v2.users WHERE email=$1)',[accounts.administrator.email])).rows[0].last_totp_step);
  while (Math.floor(Date.now()/30000) <= lastStep) await new Promise(resolve => setTimeout(resolve,250));
  location(await post('/api/v2/verification/mfa',new URLSearchParams({code:currentCode(accounts.administrator.authenticatorSecret)}),adminCookie),'/v2/admin/verification');
  let app = (await db.query('SELECT id,version FROM medbook_v2.verification_applications WHERE practitioner_id=$1 ORDER BY version DESC LIMIT 1',[workspace])).rows[0];
  location(await post('/api/v2/verification/review',new URLSearchParams({applicationId:app.id,decision:'changes_requested',note:'Please upload an updated fictional credential.'}),adminCookie),'reviewed=1');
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
  await db.query("UPDATE medbook_v2.subscriptions SET trial_started_at=now()-interval '15 days',trial_ends_at=now()-interval '1 day' WHERE practitioner_id=$1",[workspace]);
  response = await fetch(`${origin}/v2/marketplace`);
  assert.ok(!(await response.text()).includes(publicName));
  console.log('Full fictional registration → corrections → resubmission → MFA review → publication → one-time trial journey passed');
} finally { await db.end(); }
