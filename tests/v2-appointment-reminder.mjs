import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { enqueueAppointmentReminders } from '../lib/v2/appointment-reminders.ts';

const config = JSON.parse(await readFile('.medbook/v2-preview/config.json','utf8'));
const connection = {host:'127.0.0.1',port:config.port,database:'postgres'};
const owner = new pg.Client({...connection,user:'medbook',password:config.ownerPassword});
const auth = new pg.Client({...connection,user:'medbook_v2_local_auth',password:config.authPassword});
await owner.connect(); await auth.connect();
let target;
try {
  target = (await owner.query(`SELECT id,starts_at FROM medbook_v2.appointments
    WHERE status='confirmed' AND starts_at>now() ORDER BY starts_at LIMIT 1`)).rows[0];
  assert.ok(target,'A fictional future confirmed appointment is required');
  const asOf = new Date(target.starts_at.getTime()-24*3600000);
  await enqueueAppointmentReminders(auth,asOf);
  const first = (await owner.query(`SELECT id,recipient_email,subject FROM medbook_v2.email_outbox
    WHERE source_kind='reminder' AND source_id LIKE $1 ORDER BY id`,[`${target.id}:%`])).rows;
  assert.ok(first.length>=2);
  assert.ok(first.every(row=>row.subject==='Upcoming MedBook appointment'));
  await enqueueAppointmentReminders(auth,asOf);
  const second = (await owner.query(`SELECT id FROM medbook_v2.email_outbox
    WHERE source_kind='reminder' AND source_id LIKE $1 ORDER BY id`,[`${target.id}:%`])).rows;
  assert.deepEqual(second.map(row=>row.id),first.map(row=>row.id));
  console.log('Verified reminder enqueue for a confirmed fictional appointment and duplicate prevention');
} finally {
  if (target) await owner.query("DELETE FROM medbook_v2.email_outbox WHERE source_kind='reminder' AND source_id LIKE $1",[`${target.id}:%`]);
  await auth.end(); await owner.end();
}
