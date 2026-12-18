import assert from 'node:assert/strict';
import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { NextRequest } from 'next/server';
import pg from 'pg';
import { POST } from '../app/api/v2/email/webhook/route.ts';
import { mailerPool } from '../lib/v2/email-outbox.ts';

const config = JSON.parse(await readFile('.medbook/v2-preview/config.json','utf8'));
const owner = new pg.Client({host:'127.0.0.1',port:config.port,database:'postgres',user:'medbook',password:config.ownerPassword});
await owner.connect();
const providerId = `provider-${randomUUID()}`;
const sourceId = randomUUID();
const secretBytes = randomBytes(32);
process.env.RESEND_WEBHOOK_SECRET = `whsec_${secretBytes.toString('base64')}`;
process.env.MEDBOOK_V2_MAILER_DATABASE_URL = `postgresql://medbook_v2_local_mailer:${config.mailerPassword}@127.0.0.1:${config.port}/postgres`;
const sign = (body,id,timestamp=String(Math.floor(Date.now()/1000))) => {
  const signature = createHmac('sha256',secretBytes).update(`${id}.${timestamp}.${body}`).digest('base64');
  return new NextRequest('http://127.0.0.1/api/v2/email/webhook',{method:'POST',body,
    headers:{'svix-id':id,'svix-timestamp':timestamp,'svix-signature':`v1,${signature}`}});
};
try {
  await owner.query(`INSERT INTO medbook_v2.email_outbox(source_kind,source_id,recipient_email,subject,body,status,provider_id)
    VALUES('booking',$1,'fictional@medbook.test','Fictional subject','Fictional body','sent',$2)`,[sourceId,providerId]);
  const now = new Date();
  const delivered = JSON.stringify({type:'email.delivered',created_at:now.toISOString(),data:{email_id:providerId}});
  const webhookId = `msg_${randomUUID()}`;
  assert.equal((await POST(sign(delivered,webhookId))).status,204);
  assert.equal((await POST(sign(delivered,webhookId))).status,204);
  assert.equal((await owner.query('SELECT delivery_status FROM medbook_v2.email_outbox WHERE provider_id=$1',[providerId])).rows[0].delivery_status,'delivered');
  assert.equal((await owner.query('SELECT count(*)::int AS n FROM medbook_v2.email_delivery_events WHERE provider_id=$1',[providerId])).rows[0].n,1);
  const tampered = sign(delivered,`msg_${randomUUID()}`);
  tampered.headers.set('svix-signature','v1,invalid');
  assert.equal((await POST(tampered)).status,400);
  assert.equal((await POST(sign(delivered,`msg_${randomUUID()}`,String(Math.floor(Date.now()/1000)-600)))).status,400);
  const bounced = JSON.stringify({type:'email.bounced',created_at:new Date(now.getTime()+1000).toISOString(),data:{email_id:providerId}});
  assert.equal((await POST(sign(bounced,`msg_${randomUUID()}`))).status,204);
  assert.equal((await owner.query('SELECT delivery_status FROM medbook_v2.email_outbox WHERE provider_id=$1',[providerId])).rows[0].delivery_status,'bounced');
  console.log('Verified signed Resend webhook delivery, replay deduplication, tamper/stale rejection and bounce tracking');
} finally {
  await owner.query('DELETE FROM medbook_v2.email_delivery_events WHERE provider_id=$1',[providerId]);
  await owner.query('DELETE FROM medbook_v2.email_outbox WHERE source_id=$1',[sourceId]);
  await mailerPool().end();
  await owner.end();
}
