import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { deliverPendingEmails, enqueueEmail } from '../lib/v2/email-outbox.ts';

const config = JSON.parse(await readFile('.medbook/v2-preview/config.json','utf8'));
const connection = {host:'127.0.0.1',port:config.port,database:'postgres'};
const owner = new pg.Client({...connection,user:'medbook',password:config.ownerPassword});
const auth = new pg.Client({...connection,user:'medbook_v2_local_auth',password:config.authPassword});
const mailer = new pg.Pool({...connection,user:'medbook_v2_local_mailer',password:config.mailerPassword,max:2});
await owner.connect(); await auth.connect();
const source = randomUUID();
const secondSource = randomUUID();
const originalFetch = globalThis.fetch;
const originalKey = process.env.RESEND_API_KEY;
const originalFrom = process.env.MEDBOOK_V2_EMAIL_FROM;
const originalMode = process.env.MEDBOOK_V2_EMAIL_MODE;
try {
  await enqueueEmail(auth,'booking',source,'fictional@medbook.test','Fictional booking','Fictional appointment status');
  await enqueueEmail(auth,'booking',source,'fictional@medbook.test','Fictional booking','Fictional appointment status');
  const row = (await owner.query('SELECT id FROM medbook_v2.email_outbox WHERE source_kind=$1 AND source_id=$2',['booking',source])).rows[0];
  assert.ok(row);
  assert.equal((await owner.query('SELECT count(*)::int AS n FROM medbook_v2.email_outbox WHERE source_id=$1',[source])).rows[0].n,1);
  await assert.rejects(mailer.query('SELECT email FROM medbook_v2.users LIMIT 1'));
  delete process.env.MEDBOOK_V2_EMAIL_MODE;
  delete process.env.RESEND_API_KEY;
  await assert.rejects(deliverPendingEmails(mailer,20,[row.id]),/not configured/);
  assert.equal((await owner.query('SELECT attempts FROM medbook_v2.email_outbox WHERE id=$1',[row.id])).rows[0].attempts,0);
  process.env.RESEND_API_KEY = 'fictional-test-key';
  process.env.MEDBOOK_V2_EMAIL_FROM = 'MedBook <noreply@medbook.test>';
  const keys = [];
  let status = 503;
  globalThis.fetch = async (url,options) => {
    assert.equal(url,'https://api.resend.com/emails');
    keys.push(options.headers['Idempotency-Key']);
    assert.deepEqual(JSON.parse(options.body).to,['fictional@medbook.test']);
    return new Response(status===200 ? JSON.stringify({id:'provider-fictional-id'}) : '{}',
      {status,headers:{'content-type':'application/json'}});
  };
  assert.deepEqual(await deliverPendingEmails(mailer,20,[row.id]),{sent:0,retrying:1,failed:0});
  assert.equal((await owner.query('SELECT status,attempts FROM medbook_v2.email_outbox WHERE id=$1',[row.id])).rows[0].attempts,1);
  await owner.query("UPDATE medbook_v2.email_outbox SET next_attempt_at=now()-interval '1 second' WHERE id=$1",[row.id]);
  status = 200;
  assert.deepEqual(await deliverPendingEmails(mailer,20,[row.id]),{sent:1,retrying:0,failed:0});
  assert.equal(keys.length,2);
  assert.equal(keys[0],keys[1]);
  assert.deepEqual(await deliverPendingEmails(mailer,20,[row.id]),{sent:0,retrying:0,failed:0});
  assert.equal((await owner.query('SELECT status,provider_id FROM medbook_v2.email_outbox WHERE id=$1',[row.id])).rows[0].provider_id,'provider-fictional-id');
  await enqueueEmail(auth,'payment',secondSource,'fictional@medbook.test','Fictional payment','Fictional payment status');
  const second = (await owner.query('SELECT id FROM medbook_v2.email_outbox WHERE source_kind=$1 AND source_id=$2',['payment',secondSource])).rows[0];
  status = 400;
  assert.deepEqual(await deliverPendingEmails(mailer,20,[second.id]),{sent:0,retrying:0,failed:1});
  assert.equal((await owner.query('SELECT status FROM medbook_v2.email_outbox WHERE id=$1',[second.id])).rows[0].status,'failed');
  console.log('Verified durable outbox deduplication, missing-config hold, provider outage retry, stable idempotency and permanent error tracking');
} finally {
  globalThis.fetch = originalFetch;
  if (originalKey === undefined) delete process.env.RESEND_API_KEY; else process.env.RESEND_API_KEY = originalKey;
  if (originalFrom === undefined) delete process.env.MEDBOOK_V2_EMAIL_FROM; else process.env.MEDBOOK_V2_EMAIL_FROM = originalFrom;
  if (originalMode === undefined) delete process.env.MEDBOOK_V2_EMAIL_MODE; else process.env.MEDBOOK_V2_EMAIL_MODE = originalMode;
  await owner.query('DELETE FROM medbook_v2.email_outbox WHERE source_id=ANY($1::text[])',[[source,secondSource]]);
  await mailer.end(); await auth.end(); await owner.end();
}
