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
  const publicPage = await fetch(`${origin}/v2/practitioners/${profile}`);
  assert.equal(publicPage.status,200);
  assert.ok((await publicPage.text()).includes('Family medicine'));
  const pending = (await owner.query('SELECT p.slug FROM medbook_v2.practitioner_workspaces p JOIN medbook_v2.users u ON u.id=p.owner_user_id WHERE u.email=$1',[accounts.pending.email])).rows[0].slug;
  assert.equal((await fetch(`${origin}/v2/practitioners/${pending}`)).status,404);
  const restricted = new pg.Client({connectionString:`postgresql://medbook_v2_local_public:${config.publicPassword}@127.0.0.1:${config.port}/postgres`});
  await restricted.connect();
  try {
    await assert.rejects(restricted.query('SELECT private_storage_key FROM medbook_v2.credential_evidence'),{code:'42501'});
  } finally { await restricted.end(); }
  console.log('Public search, category, specialty, profile and hidden-practitioner gates passed');
} finally { await owner.end(); }
