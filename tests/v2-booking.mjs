import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import pg from 'pg';

const root = path.resolve('.medbook/v2-preview');
const config = JSON.parse(await readFile(path.join(root,'config.json'),'utf8'));
const accounts = JSON.parse(await readFile(path.join(root,'test-accounts.json'),'utf8'));
const origin = 'http://127.0.0.1:3478';
const db = new pg.Client({ host:'127.0.0.1',port:config.port,user:'medbook',password:config.ownerPassword,database:'postgres' });
await db.connect();
const post = async (action,fields,cookie) => fetch(`${origin}/api/v2/${action}`,{ method:'POST',redirect:'manual',
  headers:{ origin,'content-type':'application/x-www-form-urlencoded',...(cookie?{ cookie }: {}) },body:new URLSearchParams(fields) });
const page = async (path,cookie) => fetch(`${origin}${path}`,{ redirect:'manual',headers:cookie?{ cookie }:{} });
async function login(account) {
  const r = await post('auth/signin',{ email:account.email,password:account.password });
  assert.equal(r.status,303);
  return r.headers.get('set-cookie').split(';')[0];
}
async function mailToken(email,subject) {
  const dir = path.resolve('.medbook/v2-mail');
  const names = await readdir(dir);
  const entries = await Promise.all(names.map(async name => ({ body:await readFile(path.join(dir,name),'utf8'), time:(await stat(path.join(dir,name))).mtimeMs })));
  const body = entries.filter(x => x.body.startsWith(`To: ${email}\nSubject: ${subject}`)).sort((a,b)=>b.time-a.time)[0]?.body;
  assert.ok(body,`mail preview for ${email}`);
  return new URL(body.match(/https?:\/\/[^\s]+/)[0]).searchParams.get('token');
}
const offering = (await db.query(`SELECT p.slug,s.id FROM medbook_v2.practitioner_workspaces p
  JOIN medbook_v2.services s ON s.practitioner_id=p.id WHERE p.publication_enabled AND p.public_name='Dr Amara Moyo' AND s.active`)).rows[0];
assert.ok(offering);
let day, slots;
for (let offset=3;offset<40;offset++) {
  const d = new Date(Date.now()+offset*86400000);
  if (d.getUTCDay()!==1) continue;
  const candidate = d.toISOString().slice(0,10);
  const r = await page(`/api/v2/booking/slots?slug=${offering.slug}&service=${offering.id}&day=${candidate}`);
  if (r.status!==200) continue;
  const result = await r.json();
  if (result.slots.length>=8) { day=candidate; slots=result.slots; break; }
}
assert.ok(slots?.length>=8,'available Monday for booking test');
assert.equal((await page(`/v2/book/${offering.slug}?serviceId=${offering.id}&day=${day}`)).status,200);
const review = await page(`/v2/book/${offering.slug}/review?serviceId=${offering.id}&startsAt=${encodeURIComponent(slots[0].startsAt)}`);
assert.equal(review.status,200);
assert.match(await review.text(),/1 Fictional Avenue/);
const patient = await login(accounts.patient);
const pro = await login(accounts.approved);
const outsider = await login(accounts.pending);
  let settings = await post('notifications/settings',{},pro);
  assert.equal(settings.status,303);
  assert.equal((await db.query('SELECT email_booking_updates FROM medbook_v2.notification_preferences WHERE user_id=(SELECT id FROM medbook_v2.users WHERE email=$1)',[accounts.approved.email])).rows[0].email_booking_updates,false);
  settings = await post('notifications/settings',{emailBookingUpdates:'on'},pro);
  assert.equal(settings.status,303);
  const blockStart = new Date(new Date(slots[7].startsAt).getTime()+7200000).toISOString().slice(0,16);
  const blockEnd = new Date(new Date(slots[7].endsAt).getTime()+7200000).toISOString().slice(0,16);
  let settingResponse = await post('practitioner/manage',{action:'exception-add',startsLocal:blockStart,endsLocal:blockEnd},pro);
  assert.equal(settingResponse.status,303);
  let blocked = await (await page(`/api/v2/booking/slots?slug=${offering.slug}&service=${offering.id}&day=${day}`)).json();
  assert.ok(!blocked.slots.some(slot=>slot.startsAt===slots[7].startsAt));
  const blockId = (await db.query('SELECT id FROM medbook_v2.availability_exceptions WHERE practitioner_id=(SELECT id FROM medbook_v2.practitioner_workspaces WHERE slug=$1) ORDER BY starts_at DESC LIMIT 1',[offering.slug])).rows[0].id;
  settingResponse = await post('practitioner/manage',{action:'exception-remove',id:blockId},pro);
  assert.equal(settingResponse.status,303);
  blocked = await (await page(`/api/v2/booking/slots?slug=${offering.slug}&service=${offering.id}&day=${day}`)).json();
  assert.ok(blocked.slots.some(slot=>slot.startsAt===slots[7].startsAt));
const guestEmail = `guest-${randomUUID()}@medbook.test`;
const guestFields = { slug:offering.slug,serviceId:offering.id,startsAt:slots[0].startsAt,idempotencyKey:randomUUID(),
  bookAsGuest:'1',guestName:'Fictional Guest',guestEmail };
try {
  let r = await post('booking/create',guestFields);
  assert.equal(r.status,303); assert.match(r.headers.get('location'),/guest\/check-email\?reference=/);
  const reference = new URL(r.headers.get('location')).searchParams.get('reference');
  assert.ok(reference?.startsWith('MBV2-'));
  assert.match(await (await page(`/v2/guest/check-email?reference=${encodeURIComponent(reference)}&delivery=failed`)).text(),/Booking saved; email delayed/);
  assert.match(await (await page('/v2/guest/recover?sent=failed')).text(),/email service is temporarily unavailable/);
  r = await post('booking/create',guestFields);
  assert.equal(new URL(r.headers.get('location')).searchParams.get('reference'),reference,'idempotent retry');
  assert.equal((await page('/v2/guest/booking')).status,307);
  assert.equal((await page(`/v2/patient/appointments/${reference}`,patient)).status,307);
  assert.equal((await page(`/v2/pro/appointments/${reference}`,outsider)).status,307);
  const firstToken = await mailToken(guestEmail,'Manage your MedBook booking');
  assert.equal((await fetch(`${origin}/api/v2/booking/create`,{method:'POST',redirect:'manual',
    headers:{origin:'null','content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({})})).status,403);
  assert.equal((await fetch(`${origin}/api/v2/booking/redeem`,{method:'POST',redirect:'manual',
    headers:{origin:'https://attacker.example','content-type':'application/x-www-form-urlencoded'},
    body:new URLSearchParams({token:firstToken})})).status,403);
  r = await fetch(`${origin}/api/v2/booking/redeem`,{method:'POST',redirect:'manual',
    headers:{origin:'null','content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({token:firstToken})});
  assert.equal(r.status,303,'opaque email-client origin can redeem a single-use guest token');
  const cookies = r.headers.getSetCookie();
  assert.ok(cookies.some(value => /^medbook_v2_guest=\S+/.test(value) && /Path=\//.test(value) && !/Path=\/v2/.test(value)),
    'guest cookie must reach both the appointment page and booking action API');
  assert.ok(cookies.some(value => /medbook_v2_guest=; Path=\/v2; Max-Age=0/.test(value)),
    'old path-limited guest cookie is removed');
  const guest = r.headers.get('set-cookie').split(';')[0];
  const guestDetail = await page('/v2/guest/booking',guest);
  assert.equal(guestDetail.status,200);
  assert.match(await guestDetail.text(),/1 Fictional Avenue/);
  assert.equal((await db.query('SELECT policy_snapshot->\'consultingVenue\'->>\'address\' AS address FROM medbook_v2.appointments WHERE reference=$1',[reference])).rows[0].address,'1 Fictional Avenue');
  r = await post('booking/redeem',{token:firstToken}); assert.match(r.headers.get('location'),/error=expired/);
  r = await post('booking/recover',{reference,email:'wrong@medbook.test'}); assert.equal(r.status,303);
  r = await post('booking/recover',{reference,email:guestEmail}); assert.equal(r.status,303);
  const recoveryToken = await mailToken(guestEmail,'Manage your MedBook booking');
  assert.notEqual(recoveryToken,firstToken);
  r = await post('booking/redeem',{token:recoveryToken}); assert.equal(r.status,303);
  assert.equal((await page('/v2/guest/booking',r.headers.get('set-cookie').split(';')[0])).status,200);
  r = await post('booking/accept',{reference},pro); assert.match(r.headers.get('location'),/updated=confirmed/);
  assert.match(await (await page('/v2/guest/booking',guest)).text(),/confirmed/);
  r = await post('booking/reschedule',{reference,startsAt:slots[1].startsAt},guest);
  assert.match(r.headers.get('location'),/updated=pending/);
  r = await post('booking/cancel',{reference},guest); assert.match(r.headers.get('location'),/updated=cancelled/);
  const patientFields = {slug:offering.slug,serviceId:offering.id,startsAt:slots[2].startsAt,idempotencyKey:randomUUID()};
  r = await post('booking/create',patientFields,patient); assert.equal(r.status,303);
  const patientReference = new URL(r.headers.get('location')).pathname.split('/').at(-1);
  assert.match(await (await page('/v2/patient',patient)).text(),new RegExp(patientReference));
  assert.equal((await page(`/v2/pro/appointments/${patientReference}`,outsider)).status,307);
  r = await post('booking/accept',{reference:patientReference},pro); assert.match(r.headers.get('location'),/updated=confirmed/);
  assert.match(await (await page(`/v2/patient/appointments/${patientReference}`,patient)).text(),/confirmed/);
  const fixtureId = randomUUID();
  const profession = (await db.query("SELECT id FROM medbook_v2.professions WHERE slug='general-practice'")).rows[0].id;
  const secondOwner = (await db.query(`INSERT INTO medbook_v2.users(email,name,password_hash,email_verified_at)
    VALUES($1,'Dr Second Fictional','fixture-only',now()) RETURNING id`,[`second-${fixtureId}@medbook.test`])).rows[0].id;
  const secondSlug = `dr-second-fictional-${fixtureId.slice(0,8)}`;
  const secondWorkspace = (await db.query(`INSERT INTO medbook_v2.practitioner_workspaces(owner_user_id,slug,profession_id,
    public_name,title,biography,verification_status,publication_enabled)
    VALUES($1,$2,$3,'Dr Second Fictional','General practitioner',
      'Fictional independent practitioner for the isolated cross-practitioner patient booking test.',
      'approved',true) RETURNING id`,[secondOwner,secondSlug,profession])).rows[0].id;
  const secondService = (await db.query(`INSERT INTO medbook_v2.services(practitioner_id,name,duration_minutes,fee_minor,currency,active)
    VALUES($1,'Follow-up',30,4200,'USD',true) RETURNING id`,[secondWorkspace])).rows[0].id;
  await db.query("INSERT INTO medbook_v2.availability_rules(practitioner_id,weekday,starts_local,ends_local) VALUES($1,1,'09:00','16:00')",[secondWorkspace]);
  await db.query("INSERT INTO medbook_v2.locations(practitioner_id,label,city,address) VALUES($1,'Fictional second room','Harare','2 Fictional Avenue')",[secondWorkspace]);
  await db.query("INSERT INTO medbook_v2.subscriptions(practitioner_id,status,trial_started_at,trial_ends_at) VALUES($1,'trial_active',now(),now()+interval '14 days')",[secondWorkspace]);
  r = await post('booking/create',{slug:secondSlug,serviceId:secondService,startsAt:slots[2].startsAt,idempotencyKey:randomUUID()},patient);
  assert.match(r.headers.get('location'),/v2\/patient\/appointments/);
  const secondReference = new URL(r.headers.get('location')).pathname.split('/').at(-1);
  const patientDashboard = await (await page('/v2/patient',patient)).text();
  assert.match(patientDashboard,new RegExp(patientReference));
  assert.match(patientDashboard,new RegExp(secondReference));
  r = await post('booking/cancel',{reference:patientReference},patient); assert.match(r.headers.get('location'),/updated=cancelled/);
  const next = `/v2/book/${offering.slug}/review?serviceId=${offering.id}&startsAt=${encodeURIComponent(slots[3].startsAt)}`;
  const newEmail = `checkout-${randomUUID()}@medbook.test`;
  r = await post('auth/register-patient',{ name:'Checkout Patient',email:newEmail,password:'fictional secure password 123',terms:'on',next });
  assert.equal(new URL(r.headers.get('location')).searchParams.get('next'),next);
  const verification = await mailToken(newEmail,'Verify your MedBook email');
  r = await post('auth/verify',{token:verification,next});
  assert.equal(new URL(r.headers.get('location')).searchParams.get('next'),next);
  r = await post('auth/signin',{email:newEmail,password:'fictional secure password 123',next});
  assert.equal(new URL(r.headers.get('location')).pathname+new URL(r.headers.get('location')).search,next);
  const checkoutCookie = r.headers.get('set-cookie').split(';')[0];
  assert.equal((await page(next,checkoutCookie)).status,200);
  assert.equal((await page(`/v2/patient/appointments/${patientReference}`,checkoutCookie)).status,307);
  r = await post('booking/cancel',{reference:patientReference},checkoutCookie);
  assert.match(r.headers.get('location'),/error=denied/);
  r = await post('booking/accept',{reference:patientReference},outsider);
  assert.match(r.headers.get('location'),/error=denied/);
  r = await post('booking/create',{slug:offering.slug,serviceId:offering.id,startsAt:slots[3].startsAt,idempotencyKey:randomUUID()},checkoutCookie);
  assert.match(r.headers.get('location'),/v2\/patient\/appointments/);
  const conflictFields = {slug:offering.slug,serviceId:offering.id,startsAt:slots[4].startsAt,bookAsGuest:'1',guestName:'Race Guest'};
  const [one,two] = await Promise.all([
    post('booking/create',{...conflictFields,guestEmail:`race-a-${randomUUID()}@medbook.test`,idempotencyKey:randomUUID()}),
    post('booking/create',{...conflictFields,guestEmail:`race-b-${randomUUID()}@medbook.test`,idempotencyKey:randomUUID()}),
  ]);
  assert.equal([one,two].filter(x=>x.headers.get('location')?.includes('/guest/check-email')).length,1,'only one concurrent reservation');
  assert.equal([one,two].filter(x=>x.headers.get('location')?.includes('error=unavailable')).length,1);
  const expiringEmail = `expiring-${randomUUID()}@medbook.test`;
  r = await post('booking/create',{slug:offering.slug,serviceId:offering.id,startsAt:slots[6].startsAt,
    idempotencyKey:randomUUID(),bookAsGuest:'1',guestName:'Expiring Guest',guestEmail:expiringEmail});
  const expiringReference = new URL(r.headers.get('location')).searchParams.get('reference');
  const expiringToken = await mailToken(expiringEmail,'Manage your MedBook booking');
  await db.query("UPDATE medbook_v2.guest_booking_challenges SET expires_at=now()-interval '1 minute' WHERE token_hash=public.digest($1,'sha256')",[expiringToken]);
  r = await post('booking/redeem',{token:expiringToken}); assert.match(r.headers.get('location'),/error=expired/);
  await db.query("UPDATE medbook_v2.appointments SET request_expires_at=now()-interval '1 minute' WHERE reference=$1",[expiringReference]);
  await page(`/api/v2/booking/slots?slug=${offering.slug}&service=${offering.id}&day=${day}`);
  assert.equal((await db.query('SELECT status FROM medbook_v2.appointments WHERE reference=$1',[expiringReference])).rows[0].status,'expired');
  const pendingSlug = (await db.query("SELECT slug FROM medbook_v2.practitioner_workspaces WHERE public_name='Dr Tariro Ncube'")).rows[0].slug;
  r = await post('booking/create',{slug:pendingSlug,serviceId:offering.id,startsAt:slots[5].startsAt,idempotencyKey:randomUUID(),bookAsGuest:'1',guestName:'Denied Guest',guestEmail:'denied@medbook.test'});
  assert.match(r.headers.get('location'),/error=unavailable/);
  const ownerId = (await db.query('SELECT owner_user_id FROM medbook_v2.practitioner_workspaces WHERE slug=$1',[offering.slug])).rows[0].owner_user_id;
  const practitionerId = (await db.query('SELECT id FROM medbook_v2.practitioner_workspaces WHERE slug=$1',[offering.slug])).rows[0].id;
  const patientId = (await db.query('SELECT id FROM medbook_v2.users WHERE email=$1',[accounts.patient.email])).rows[0].id;
  for (const outcome of ['complete','no_show']) {
    const oldReference = `MBV2-PAST-${randomUUID().slice(0,8).toUpperCase()}`;
    await db.query(`INSERT INTO medbook_v2.appointments(reference,practitioner_id,service_id,patient_user_id,
      starts_at,ends_at,status,fee_minor,currency,service_name,idempotency_key)
      VALUES($1,$2,$3,$4,now()-interval '40 days',now()-interval '40 days'+interval '30 minutes',
      'confirmed',3500,'USD','Consultation',$5)`,[oldReference,practitionerId,offering.id,patientId,randomUUID()]);
    r = await post(`booking/${outcome}`,{reference:oldReference},outsider);
    assert.match(r.headers.get('location'),/error=denied/);
    r = await post(`booking/${outcome}`,{reference:oldReference},pro);
    assert.match(r.headers.get('location'),new RegExp(`updated=${outcome === 'complete' ? 'completed' : 'no_show'}`));
  }
  await db.query('UPDATE medbook_v2.users SET suspended_at=now() WHERE id=$1',[ownerId]);
  try {
    const hidden = await page(`/api/v2/booking/slots?slug=${offering.slug}&service=${offering.id}&day=${day}`);
    assert.equal(hidden.status,404);
  } finally { await db.query('UPDATE medbook_v2.users SET suspended_at=NULL WHERE id=$1',[ownerId]); }
  console.log('Guest, patient, checkout return, practitioner approval, recovery, reschedule, cancel, concurrency and eligibility journeys passed');
} finally { await db.end(); }
