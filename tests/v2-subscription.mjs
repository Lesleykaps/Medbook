import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { reconcileSubscriptions } from '../lib/v2/subscription.ts';

const config = JSON.parse(await readFile('.medbook/v2-preview/config.json','utf8'));
const accounts = JSON.parse(await readFile('.medbook/v2-preview/test-accounts.json','utf8'));
const origin = 'http://127.0.0.1:3478';
const db = new pg.Client({host:'127.0.0.1',port:config.port,user:'medbook',password:config.ownerPassword,database:'postgres'});
await db.connect();
const post = (fields,cookie) => fetch(`${origin}/api/v2/subscription/cancel`,{method:'POST',redirect:'manual',
  headers:{origin,'content-type':'application/x-www-form-urlencoded',cookie},body:new URLSearchParams(fields)});
async function login(account) {
  const r = await fetch(`${origin}/api/v2/auth/signin`,{method:'POST',redirect:'manual',
    headers:{origin,'content-type':'application/x-www-form-urlencoded'},
    body:new URLSearchParams({email:account.email,password:account.password})});
  assert.equal(r.status,303);
  return r.headers.get('set-cookie').split(';')[0];
}
try {
  const pro = await login(accounts.approved);
  const patient = await login(accounts.patient);
  const own = (await db.query('SELECT p.id FROM medbook_v2.practitioner_workspaces p JOIN medbook_v2.users u ON u.id=p.owner_user_id WHERE u.email=$1',[accounts.approved.email])).rows[0].id;
  assert.match(await (await fetch(`${origin}/v2/pro/subscription`,{headers:{cookie:pro}})).text(),/trial active/);
  let r = await post({cancel:'true'},patient);
  assert.match(r.headers.get('location'),/error=denied/);
  r = await post({cancel:'true'},pro); assert.match(r.headers.get('location'),/saved=1/);
  assert.equal((await db.query('SELECT cancel_at_period_end FROM medbook_v2.subscriptions WHERE practitioner_id=$1',[own])).rows[0].cancel_at_period_end,true);
  r = await post({cancel:'false'},pro); assert.match(r.headers.get('location'),/saved=1/);
  assert.equal((await db.query('SELECT cancel_at_period_end FROM medbook_v2.subscriptions WHERE practitioner_id=$1',[own])).rows[0].cancel_at_period_end,false);
  const fixture = randomUUID();
  const owners = [];
  for (let i=0;i<3;i++) {
    const user = (await db.query('INSERT INTO medbook_v2.users(email,name,password_hash,email_verified_at) VALUES($1,$2,$3,now()) RETURNING id',
      [`lifecycle-${i}-${fixture}@medbook.test`,'Lifecycle Fixture','test-only'])).rows[0].id;
    const workspace = (await db.query('INSERT INTO medbook_v2.practitioner_workspaces(owner_user_id,slug) VALUES($1,$2) RETURNING id',
      [user,`lifecycle-${i}-${fixture}`])).rows[0].id;
    owners.push(workspace);
  }
  await db.query("INSERT INTO medbook_v2.subscriptions(practitioner_id,status,trial_started_at,trial_ends_at) VALUES($1,'trial_active',now()-interval '15 days',now()-interval '1 day')",[owners[0]]);
  await db.query("INSERT INTO medbook_v2.subscriptions(practitioner_id,status,period_ends_at) VALUES($1,'active',now()-interval '1 day')",[owners[1]]);
  await db.query("INSERT INTO medbook_v2.subscriptions(practitioner_id,status,period_ends_at,cancel_at_period_end) VALUES($1,'active',now()-interval '1 day',true)",[owners[2]]);
  await db.query('BEGIN');
  const changed = await reconcileSubscriptions(db,new Date(),owners);
  await db.query('COMMIT');
  assert.ok(changed>=3);
  const statuses = (await db.query('SELECT practitioner_id,status FROM medbook_v2.subscriptions WHERE practitioner_id=ANY($1)',[owners])).rows;
  assert.deepEqual(owners.map(id=>statuses.find(row=>row.practitioner_id===id).status),['expired','past_due','cancelled']);
  await db.query('BEGIN');
  assert.equal(await reconcileSubscriptions(db,new Date(),owners),0,'reconciliation is idempotent');
  await db.query('COMMIT');
  r = await post({cancel:'false'},pro);
  assert.match(r.headers.get('location'),/saved=1/);
  console.log('Subscription self-service, ownership, expiry, past-due, cancellation and idempotent reconciliation passed');
} finally { await db.end(); }
