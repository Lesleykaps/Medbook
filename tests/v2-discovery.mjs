import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import pg from 'pg';

const origin = 'http://127.0.0.1:3478';
const root = path.resolve('.medbook/v2-preview');
const config = JSON.parse(await readFile(path.join(root,'config.json'),'utf8'));
const accounts = JSON.parse(await readFile(path.join(root,'test-accounts.json'),'utf8'));
const owner = new pg.Client({ connectionString: `postgresql://medbook:${config.ownerPassword}@127.0.0.1:${config.port}/postgres` });
await owner.connect();
let acceptanceLocationId;
let originalProfile;
try {
  const response = await fetch(`${origin}/api/v2/auth/signin`, { method:'POST',redirect:'manual',
    headers:{ origin,'content-type':'application/x-www-form-urlencoded' },
    body:new URLSearchParams({ email:accounts.approved.email,password:accounts.approved.password }) });
  assert.equal(response.status,303);
  const cookie = response.headers.get('set-cookie').split(';')[0];
  const id = (await owner.query("SELECT id FROM medbook_v2.specialties WHERE slug='family-medicine'")).rows[0].id;
  const already = await owner.query("SELECT 1 FROM medbook_v2.practitioner_specialties ps JOIN medbook_v2.practitioner_workspaces p ON p.id=ps.practitioner_id JOIN medbook_v2.users u ON u.id=p.owner_user_id WHERE u.email=$1 AND ps.specialty_id=$2",[accounts.approved.email,id]);
  if (!already.rowCount) {
    const saved = await fetch(`${origin}/api/v2/practitioner/manage`,{ method:'POST',redirect:'manual',
      headers:{origin,cookie,'content-type':'application/x-www-form-urlencoded'},
      body:new URLSearchParams({action:'specialty',id,selected:'true'}) });
    assert.equal(saved.status,303);
  }
  const listing = await fetch(`${origin}/v2/marketplace?category=general-practice&specialty=family-medicine`);
  assert.equal(listing.status,200);
  const html = await listing.text();
  assert.ok(html.includes('Dr Amara Moyo'));
  assert.ok(!html.includes('Dr Tariro Ncube'));
  assert.ok(!html.includes('Dr Nyasha Dube'));
  const dentist = await fetch(`${origin}/v2/marketplace?category=dentistry`);
  assert.ok(!(await dentist.text()).includes('Dr Amara Moyo'));
  const profile = (await owner.query('SELECT p.slug FROM medbook_v2.practitioner_workspaces p JOIN medbook_v2.users u ON u.id=p.owner_user_id WHERE u.email=$1',[accounts.approved.email])).rows[0].slug;
  originalProfile = (await owner.query('SELECT p.id,p.public_name,p.title,p.biography,p.qualifications,p.languages FROM medbook_v2.practitioner_workspaces p JOIN medbook_v2.users u ON u.id=p.owner_user_id WHERE u.email=$1',[accounts.approved.email])).rows[0];
  const savedDetails = await fetch(`${origin}/api/v2/practitioner/profile`,{method:'POST',redirect:'manual',headers:{origin,cookie,'content-type':'application/x-www-form-urlencoded'},
    body:new URLSearchParams({publicName:originalProfile.public_name,title:originalProfile.title,biography:originalProfile.biography,
      qualifications:'Fictional medical degree for isolated acceptance testing',languages:'English, Shona'})});
  assert.equal(savedDetails.status,303);
  const savedLocation = await fetch(`${origin}/api/v2/practitioner/manage`,{method:'POST',redirect:'manual',headers:{origin,cookie,'content-type':'application/x-www-form-urlencoded'},
    body:new URLSearchParams({action:'location-save',label:'Fictional consulting room',city:'Acceptance Harare',address:'1 Fictional Avenue'})});
  assert.equal(savedLocation.status,303);
  acceptanceLocationId=(await owner.query('SELECT id FROM medbook_v2.locations WHERE practitioner_id=$1 AND city=$2 ORDER BY id DESC LIMIT 1',[originalProfile.id,'Acceptance Harare'])).rows[0].id;
  const publicPage = await fetch(`${origin}/v2/practitioners/${profile}`);
  assert.equal(publicPage.status,200);
  const publicHtml=await publicPage.text();
  assert.ok(publicHtml.includes('Family medicine'));
  assert.ok(publicHtml.includes('Fictional medical degree') && publicHtml.includes('English') && publicHtml.includes('Acceptance Harare'));
  assert.ok((await (await fetch(`${origin}/v2/marketplace?city=Acceptance%20Harare&currency=USD&maxFee=40&accepting=yes`)).text()).includes('Dr Amara Moyo'));
  assert.ok(!(await (await fetch(`${origin}/v2/marketplace?city=Acceptance%20Harare&currency=USD&maxFee=1`)).text()).includes('Dr Amara Moyo'));
  const service=(await owner.query('SELECT id FROM medbook_v2.services WHERE practitioner_id=$1 AND active ORDER BY fee_minor LIMIT 1',[originalProfile.id])).rows[0].id;
  let openDay;
  for (let offset=1;offset<=30 && !openDay;offset++) {
    const day=new Date(Date.now()+offset*86400000).toISOString().slice(0,10);
    const slots=await (await fetch(`${origin}/api/v2/booking/slots?slug=${profile}&service=${service}&day=${day}`)).json();
    if (slots.slots?.length) openDay=day;
  }
  assert.ok(openDay,'Approved practitioner needs an actual open day for discovery acceptance');
  assert.ok((await (await fetch(`${origin}/v2/marketplace?city=Acceptance%20Harare&day=${openDay}`)).text()).includes('Dr Amara Moyo'));
  assert.ok(!(await (await fetch(`${origin}/v2/marketplace?city=Acceptance%20Harare&day=2099-01-01`)).text()).includes('Dr Amara Moyo'));
  const pending = (await owner.query('SELECT p.slug FROM medbook_v2.practitioner_workspaces p JOIN medbook_v2.users u ON u.id=p.owner_user_id WHERE u.email=$1',[accounts.pending.email])).rows[0].slug;
  assert.equal((await fetch(`${origin}/v2/practitioners/${pending}`)).status,404);
  const restricted = new pg.Client({connectionString:`postgresql://medbook_v2_local_public:${config.publicPassword}@127.0.0.1:${config.port}/postgres`});
  await restricted.connect();
  try {
    await assert.rejects(restricted.query('SELECT private_storage_key FROM medbook_v2.credential_evidence'),{code:'42501'});
    assert.equal((await restricted.query('SELECT qualifications,languages FROM medbook_v2.practitioner_workspaces WHERE slug=$1',[pending])).rowCount,0);
    await assert.rejects(restricted.query("UPDATE medbook_v2.locations SET city='Other' WHERE id=$1",[acceptanceLocationId]),{code:'42501'});
  } finally { await restricted.end(); }
  const invisible=(await owner.query('SELECT id FROM medbook_v2.practitioner_workspaces WHERE slug=$1',[pending])).rows[0].id;
  await owner.query("INSERT INTO medbook_v2.locations(practitioner_id,label,city,address) VALUES($1,'Fictional private','Hidden Harare','2 Fictional Avenue')",[invisible]);
  try { const hiddenHtml=await (await fetch(`${origin}/v2/marketplace?city=Hidden%20Harare`)).text();
    assert.ok(!hiddenHtml.includes('Dr Tariro Ncube') && !hiddenHtml.includes('<option value="Hidden Harare"')); }
  finally { await owner.query("DELETE FROM medbook_v2.locations WHERE practitioner_id=$1 AND city='Hidden Harare'",[invisible]); }
  console.log('Public search, detail fields, city/fee/real-slot filters and hidden-practitioner gates passed');
} finally {
  if (acceptanceLocationId) await owner.query('DELETE FROM medbook_v2.locations WHERE id=$1',[acceptanceLocationId]);
  if (originalProfile) await owner.query('UPDATE medbook_v2.practitioner_workspaces SET qualifications=$2,languages=$3 WHERE id=$1',[originalProfile.id,originalProfile.qualifications,originalProfile.languages]);
  await owner.end();
}
