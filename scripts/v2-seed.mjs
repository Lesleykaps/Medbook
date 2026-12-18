import { createHash, randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import pg from 'pg';
import { hashPassword } from '../lib/v2/auth.ts';
import { currentCode, newFactorSecret, sealFactor } from '../lib/v2/admin-factor.ts';
import { reviewApplication, setPublication, submitApplication, uploadEvidence, verifyAdminMfa } from '../lib/v2/verification.ts';

const root = path.resolve('.medbook/v2-preview');
const configFile = path.join(root, 'config.json');
if (!existsSync(configFile)) throw new Error('Start the isolated V2 preview before seeding accounts');
const config = JSON.parse(await readFile(configFile, 'utf8'));
const credentialsFile = path.join(root, 'test-accounts.json');
if (existsSync(credentialsFile)) {
  console.log(`Fictional test accounts already exist: ${credentialsFile}`);
  process.exit(0);
}

// Small valid PDF containing no private information.
function fictionalPdf() {
  const message = 'FICTIONAL MEDBOOK CREDENTIAL - TEST DATA ONLY';
  const stream = `BT /F1 18 Tf 40 730 Td (${message}) Tj ET`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`,
  ];
  let source = '%PDF-1.4\n';
  const offsets = [0];
  for (const [index, body] of objects.entries()) {
    offsets.push(Buffer.byteLength(source));
    source += `${index + 1} 0 obj\n${body}\nendobj\n`;
  }
  const xref = Buffer.byteLength(source);
  source += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets.slice(1)) source += `${String(offset).padStart(10,'0')} 00000 n \n`;
  source += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(source);
}
const fixture = fictionalPdf();
const fixtureFile = path.join(root, 'fictional-credential.pdf');
await mkdir(root, { recursive: true });
await writeFile(fixtureFile, fixture, { mode: 0o600 });
config.devCleanSha256 = createHash('sha256').update(fixture).digest('hex');
await writeFile(configFile, JSON.stringify(config), { mode: 0o600 });
process.env.MEDBOOK_V2_EVIDENCE_KEY = config.evidenceKey;
process.env.MEDBOOK_V2_EVIDENCE_DIR = path.join(root, 'evidence');
process.env.MEDBOOK_V2_DEV_CLEAN_SHA256 = config.devCleanSha256;
process.env.MEDBOOK_V2_ADMIN_FACTOR_KEY = config.adminFactorKey;

const password = randomBytes(15).toString('base64url');
const factorSecret = newFactorSecret();
const accounts = {
  patient: { email: 'patient.demo@medbook.test', password },
  approved: { email: 'approved.pro@medbook.test', password },
  pending: { email: 'pending.pro@medbook.test', password },
  corrections: { email: 'corrections.pro@medbook.test', password },
  administrator: { email: 'admin.demo@medbook.test', password, authenticatorSecret: factorSecret },
};
const client = new pg.Client({ connectionString: `postgresql://medbook:${config.ownerPassword}@127.0.0.1:${config.port}/postgres` });
await client.connect();
try {
  await client.query('BEGIN');
  const passwordHash = await hashPassword(password);
  const users = {};
  for (const [kind, account] of Object.entries(accounts)) {
    const name = { patient: 'Fictional Patient', approved: 'Dr Amara Moyo', pending: 'Dr Tariro Ncube',
      corrections: 'Dr Nyasha Dube', administrator: 'Fictional Administrator' }[kind];
    const row = await client.query(
      'INSERT INTO medbook_v2.users(email,name,password_hash,email_verified_at,terms_accepted_at) VALUES($1,$2,$3,now(),now()) RETURNING id',
      [account.email,name,passwordHash]);
    users[kind] = row.rows[0].id;
  }
  await client.query('INSERT INTO medbook_v2.patient_profiles(user_id) VALUES($1)', [users.patient]);
  await client.query("INSERT INTO medbook_v2.platform_grants(user_id,permission) VALUES($1,'verification')", [users.administrator]);
  for (const permission of ['finance','support','security','operations'])
    await client.query('INSERT INTO medbook_v2.platform_grants(user_id,permission) VALUES($1,$2)',[users.administrator,permission]);
  await client.query('INSERT INTO medbook_v2.admin_factors(user_id,secret_encrypted) VALUES($1,$2)',
    [users.administrator,sealFactor(factorSecret,users.administrator)]);
  const adminToken = randomBytes(32).toString('base64url');
  await client.query("INSERT INTO medbook_v2.sessions(user_id,token_hash,expires_at) VALUES($1,public.digest($2,'sha256'),now()+interval '1 day')",
    [users.administrator,adminToken]);
  await verifyAdminMfa(client,adminToken,currentCode(factorSecret));
  const profession = (await client.query("SELECT id FROM medbook_v2.professions WHERE slug='general-practice'")).rows[0].id;
  for (const kind of ['approved','pending','corrections']) {
    const id = users[kind];
    const name = { approved: 'Dr Amara Moyo', pending: 'Dr Tariro Ncube', corrections: 'Dr Nyasha Dube' }[kind];
    const workspace = (await client.query(
      `INSERT INTO medbook_v2.practitioner_workspaces(owner_user_id,slug,profession_id,public_name,title,biography)
       VALUES($1,$2,$3,$4,'General practitioner',$5) RETURNING id`,
      [id,`pending-${id}`,profession,name,`${name} is a fictional independent practitioner used only to test MedBook V2 onboarding and verification.`])).rows[0].id;
    await client.query("INSERT INTO medbook_v2.services(practitioner_id,name,description,duration_minutes,fee_minor,currency,active) VALUES($1,'Consultation','General consultation',30,3500,'USD',true)", [workspace]);
    await client.query("INSERT INTO medbook_v2.locations(practitioner_id,label,city,address) VALUES($1,'Fictional consulting room','Harare','1 Fictional Avenue')",[workspace]);
    await client.query("INSERT INTO medbook_v2.availability_rules(practitioner_id,weekday,starts_local,ends_local) VALUES($1,1,'09:00','16:00')", [workspace]);
    const token = randomBytes(32).toString('base64url');
    await client.query("INSERT INTO medbook_v2.sessions(user_id,token_hash,expires_at) VALUES($1,public.digest($2,'sha256'),now()+interval '1 day')", [id,token]);
    await uploadEvidence(client,token,new File([fixture],'fictional-credential.pdf',{type:'application/pdf'}));
    const applicationId = await submitApplication(client,token);
    if (kind === 'approved') {
      const evidenceId = (await client.query('SELECT id FROM medbook_v2.credential_evidence WHERE application_id=$1 AND scan_status=\'clean\'',[applicationId])).rows[0].id;
      await client.query("INSERT INTO medbook_v2.audit_events(actor_user_id,action,subject_type,subject_id) VALUES($1,'verification.evidence_access','credential_evidence',$2)",[users.administrator,evidenceId]);
      await reviewApplication(client,adminToken,{applicationId,decision:'approved',note:'Fictional credential reviewed for isolated V2 demonstration.'});
      await setPublication(client,token,true);
    }
    if (kind === 'corrections') await reviewApplication(client,adminToken,{applicationId,decision:'changes_requested',note:'Please provide an updated fictional credential for the demonstration.'});
  }
  await client.query('COMMIT');
} catch (error) {
  await client.query('ROLLBACK');
  throw error;
} finally { await client.end(); }
await writeFile(credentialsFile, JSON.stringify(accounts,null,2), { flag: 'wx', mode: 0o600 });
console.log(`Fictional test accounts saved to ${credentialsFile}`);
console.log(`Fictional credential fixture saved to ${fixtureFile}`);
