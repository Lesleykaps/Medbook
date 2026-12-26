import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { NextRequest } from 'next/server';

const config=JSON.parse(await readFile('.medbook/v2-preview/config.json','utf8'));
process.env.MEDBOOK_V2_AUTH_DATABASE_URL=`postgresql://medbook_v2_local_auth:${config.authPassword}@127.0.0.1:${config.port}/postgres`;
process.env.MEDBOOK_V2_EMAIL_MODE='provider-test';
process.env.MEDBOOK_V2_PUBLIC_ORIGIN='http://127.0.0.1:3478';
process.env.RESEND_API_KEY='fictional-test-key';
process.env.MEDBOOK_V2_EMAIL_FROM='noreply@medbook.test';
const { POST }=await import('../app/api/v2/booking/[action]/route.ts');
const { authPool }=await import('../lib/v2/runtime.ts');
const origin='http://127.0.0.1:3478';
const db=new pg.Client({host:'127.0.0.1',port:config.port,user:'medbook',password:config.ownerPassword,database:'postgres'});
await db.connect();
const originalFetch=globalThis.fetch;
const request=(action,fields)=>new NextRequest(`${origin}/api/v2/booking/${action}`,{
  method:'POST',headers:{host:'127.0.0.1:3478',origin,'content-type':'application/x-www-form-urlencoded'},
  body:new URLSearchParams(fields),
});
const call=(action,fields)=>POST(request(action,fields),{params:Promise.resolve({action})});
try {
  const offering=(await db.query(`SELECT p.slug,s.id FROM medbook_v2.practitioner_workspaces p
    JOIN medbook_v2.services s ON s.practitioner_id=p.id WHERE p.public_name='Dr Amara Moyo' AND s.active LIMIT 1`)).rows[0];
  assert.ok(offering);
  let slot;
  for(let offset=3;offset<40 && !slot;offset++){
    const date=new Date(Date.now()+offset*86400000);
    if(date.getUTCDay()!==1) continue;
    const day=date.toISOString().slice(0,10);
    const response=await originalFetch(`${origin}/api/v2/booking/slots?slug=${offering.slug}&service=${offering.id}&day=${day}`);
    if(response.ok) slot=(await response.json()).slots[0];
  }
  assert.ok(slot,'an eligible fictional guest slot exists');
  let attempts=0;
  globalThis.fetch=async (url,options)=>{
    if(String(url)==='https://api.resend.com/emails') { attempts++; assert.equal(options.method,'POST'); return new Response('simulated outage',{status:503}); }
    return originalFetch(url,options);
  };
  const key=randomUUID(),email=`email-failure-${key}@medbook.test`;
  const fields={slug:offering.slug,serviceId:offering.id,startsAt:slot.startsAt,
    idempotencyKey:key,bookAsGuest:'1',guestName:'Fictional Email Failure',guestEmail:email};
  const first=await call('create',fields);
  assert.equal(first.status,303);
  const firstUrl=new URL(first.headers.get('location'));
  assert.equal(firstUrl.searchParams.get('delivery'),'failed');
  const reference=firstUrl.searchParams.get('reference');
  assert.match(reference,/^MBV2-/);
  const second=await call('create',fields);
  assert.equal(new URL(second.headers.get('location')).searchParams.get('reference'),reference);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM medbook_v2.appointments WHERE idempotency_key=$1',[key])).rows[0].n,1);
  const failedRecovery=await call('recover',{reference,email});
  assert.equal(new URL(failedRecovery.headers.get('location')).searchParams.get('sent'),'failed');
  assert.equal(attempts,3);
  globalThis.fetch=async (url,options)=>String(url)==='https://api.resend.com/emails'
    ? new Response(JSON.stringify({id:'fictional-delivery'}),{status:200,headers:{'content-type':'application/json'}})
    : originalFetch(url,options);
  const recovered=await call('recover',{reference,email});
  assert.equal(new URL(recovered.headers.get('location')).searchParams.get('sent'),'1');
  assert.equal((await db.query(`SELECT count(*)::int AS n FROM medbook_v2.guest_booking_challenges c
    JOIN medbook_v2.appointments a ON a.id=c.appointment_id WHERE a.reference=$1`,[reference])).rows[0].n,4);
  console.log('Provider outage preserves booking/reference, idempotent retry and successful recovery after provider restoration');
} finally {
  globalThis.fetch=originalFetch;
  await db.end();
  await authPool().end();
}
