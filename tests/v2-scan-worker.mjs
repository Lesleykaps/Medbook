import assert from 'node:assert/strict';
import { createCipheriv, createHash, randomBytes, randomUUID } from 'node:crypto';
import { createServer } from 'node:net';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import pg from 'pg';
import { deletePrivateBlob, putPrivateBlob } from '../lib/v2/private-blob.ts';
import { scanPendingDocuments } from '../lib/v2/scan-worker.ts';

const config = JSON.parse(await readFile('.medbook/v2-preview/config.json','utf8'));
const owner = new pg.Client({ host:'127.0.0.1',port:config.port,user:'medbook',password:config.ownerPassword,database:'postgres' });
const scanner = new pg.Pool({ host:'127.0.0.1',port:config.port,user:'medbook_v2_local_scanner',password:config.scannerPassword,database:'postgres',max:2 });
process.env.MEDBOOK_V2_EVIDENCE_KEY = config.evidenceKey;
process.env.MEDBOOK_V2_EVIDENCE_DIR = path.resolve('.medbook/v2-preview/evidence');
const encrypt = (raw,context) => {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm',Buffer.from(config.evidenceKey,'hex'),iv);
  cipher.setAAD(Buffer.from(context));
  const body = Buffer.concat([cipher.update(raw),cipher.final()]);
  return Buffer.concat([iv,cipher.getAuthTag(),body]);
};
const server = createServer(socket => {
  let request = Buffer.alloc(0);
  socket.on('data', part => {
    request = Buffer.concat([request,part]);
    if (request.length < 14 || !request.subarray(0,10).equals(Buffer.from('zINSTREAM\0'))) return;
    const size = request.readUInt32BE(10);
    if (request.length < 14+size+4) return;
    const raw = request.subarray(14,14+size);
    socket.end(raw.includes(Buffer.from('UNAVAILABLE')) ? 'stream: scanner error\0' :
      raw.includes(Buffer.from('MALICIOUS')) ? 'stream: Test-Signature FOUND\0' : 'stream: OK\0');
  });
});
await owner.connect();
await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
process.env.MEDBOOK_V2_CLAMD_PORT = String(server.address().port);
const keys = [];
let evidenceId, unavailableId, submissionId, invoiceId;
try {
  const applicationId = (await owner.query('SELECT id FROM medbook_v2.verification_applications ORDER BY id LIMIT 1')).rows[0].id;
  const rawCredential = Buffer.from('%PDF-1.4\nFICTIONAL CLEAN DOCUMENT');
  const credentialKey = `${randomUUID()}.enc`;
  keys.push(credentialKey);
  await putPrivateBlob(credentialKey,encrypt(rawCredential,applicationId));
  evidenceId = (await owner.query(`INSERT INTO medbook_v2.credential_evidence(application_id,private_storage_key,sha256,scan_status,filename,mime_type,size_bytes)
    VALUES($1,$2,$3,'quarantined','fictional-scan.pdf','application/pdf',$4) RETURNING id`,
    [applicationId,credentialKey,createHash('sha256').update(rawCredential).digest('hex'),rawCredential.length])).rows[0].id;
  const practitionerId = (await owner.query('SELECT id FROM medbook_v2.practitioner_workspaces ORDER BY id LIMIT 1')).rows[0].id;
  invoiceId = (await owner.query(`INSERT INTO medbook_v2.subscription_invoices(invoice_number,practitioner_id,cycle_key,amount_minor,currency)
    VALUES($1,$2,now()+interval '10 years',4000,'USD') RETURNING id`,[`SCAN-${randomUUID()}`,practitionerId])).rows[0].id;
  submissionId = (await owner.query(`INSERT INTO medbook_v2.payment_submissions(invoice_id,payment_reference)
    VALUES($1,$2) RETURNING id`,[invoiceId,`SCAN-${randomUUID()}`])).rows[0].id;
  const paymentKey = `payment-${randomUUID()}.enc`;
  keys.push(paymentKey);
  await putPrivateBlob(paymentKey,encrypt(Buffer.from('%PDF-1.4\nFICTIONAL MALICIOUS TEST'),submissionId));
  await owner.query(`UPDATE medbook_v2.payment_submissions SET proof_storage_key=$2,proof_filename='fictional-scan.pdf',
    proof_mime_type='application/pdf',proof_size_bytes=33 WHERE id=$1`,[submissionId,paymentKey]);
  await assert.rejects(scanner.query('SELECT email FROM medbook_v2.users LIMIT 1'));
  await assert.rejects(scanner.query('SELECT reference FROM medbook_v2.appointments LIMIT 1'));
  assert.deepEqual(await scanPendingDocuments(scanner,20,[evidenceId,submissionId]),{clean:1,rejected:1,quarantined:0});
  assert.equal((await owner.query('SELECT scan_status FROM medbook_v2.credential_evidence WHERE id=$1',[evidenceId])).rows[0].scan_status,'clean');
  assert.equal((await owner.query('SELECT proof_scan_status FROM medbook_v2.payment_submissions WHERE id=$1',[submissionId])).rows[0].proof_scan_status,'rejected');
  const unavailableRaw = Buffer.from('%PDF-1.4\nFICTIONAL UNAVAILABLE TEST');
  const unavailableKey = `${randomUUID()}.enc`;
  keys.push(unavailableKey);
  await putPrivateBlob(unavailableKey,encrypt(unavailableRaw,applicationId));
  unavailableId = (await owner.query(`INSERT INTO medbook_v2.credential_evidence(application_id,private_storage_key,sha256,scan_status)
    VALUES($1,$2,$3,'quarantined') RETURNING id`,
    [applicationId,unavailableKey,createHash('sha256').update(unavailableRaw).digest('hex')])).rows[0].id;
  assert.deepEqual(await scanPendingDocuments(scanner,20,[unavailableId]),{clean:0,rejected:0,quarantined:1});
  const pending = (await owner.query('SELECT scan_status,scan_attempted_at FROM medbook_v2.credential_evidence WHERE id=$1',[unavailableId])).rows[0];
  assert.equal(pending.scan_status,'quarantined');
  assert.ok(pending.scan_attempted_at);
  console.log('Restricted scanner role classified clean and malicious-test documents while leaving scanner errors quarantined');
} finally {
  if (evidenceId) await owner.query('DELETE FROM medbook_v2.credential_evidence WHERE id=$1',[evidenceId]);
  if (unavailableId) await owner.query('DELETE FROM medbook_v2.credential_evidence WHERE id=$1',[unavailableId]);
  if (submissionId) await owner.query('DELETE FROM medbook_v2.payment_submissions WHERE id=$1',[submissionId]);
  if (invoiceId) await owner.query('DELETE FROM medbook_v2.subscription_invoices WHERE id=$1',[invoiceId]);
  for (const key of keys) await deletePrivateBlob(key).catch(()=>{});
  await scanner.end();
  await owner.end();
  await new Promise(resolve => server.close(resolve));
}
