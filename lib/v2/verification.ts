import { createCipheriv, createHash, randomBytes, randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { z } from "zod";
import { openFactor, verifyCode } from "./admin-factor";
import { AuthError, sessionUser } from "./auth";
import { deletePrivateBlob, putPrivateBlob } from "./private-blob";
import { enqueueEmail } from "./email-outbox";

const digest = (value: string) => createHash("sha256").update(value).digest();
export class VerificationError extends Error {
  constructor(public code: "denied" | "mfa" | "incomplete" | "conflict" | "invalid") { super(code); }
}
async function practitioner(c: PoolClient, token: string) {
  const user = await sessionUser(c, token);
  if (!user?.practitioner) throw new VerificationError("denied");
  const result = await c.query<{ id: string }>(
    "SELECT id FROM medbook_v2.practitioner_workspaces WHERE owner_user_id=$1", [user.id]);
  if (!result.rowCount) throw new VerificationError("denied");
  return { userId: user.id, workspaceId: result.rows[0].id };
}
export async function latestApplication(c: PoolClient, workspaceId: string) {
  const result = await c.query<{ id: string; version: number; status: string; decision_note: string | null }>(
    "SELECT id,version,status,decision_note FROM medbook_v2.verification_applications WHERE practitioner_id=$1 ORDER BY version DESC LIMIT 1", [workspaceId]);
  return result.rows[0] ?? null;
}
async function draftApplication(c: PoolClient, workspaceId: string) {
  const latest = await latestApplication(c, workspaceId);
  if (latest?.status === "draft") return latest.id;
  if (latest && !["changes_requested", "rejected"].includes(latest.status)) throw new VerificationError("conflict");
  const result = await c.query<{ id: string }>(
    "INSERT INTO medbook_v2.verification_applications(practitioner_id,version,status) VALUES($1,$2,'draft') RETURNING id",
    [workspaceId, (latest?.version ?? 0) + 1]);
  return result.rows[0].id;
}
export async function beginRevision(c: PoolClient, token: string) {
  const { workspaceId } = await practitioner(c, token);
  const latest = await latestApplication(c, workspaceId);
  if (!latest || !["changes_requested", "rejected"].includes(latest.status)) throw new VerificationError("conflict");
  return draftApplication(c, workspaceId);
}
function evidenceType(bytes: Buffer) {
  if (bytes.subarray(0,5).toString() === "%PDF-") return "application/pdf";
  if (bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) return "image/png";
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  throw new VerificationError("invalid");
}
export async function uploadEvidence(c: PoolClient, token: string, file: File) {
  if (file.size < 10 || file.size > 5_000_000) throw new VerificationError("invalid");
  const { workspaceId } = await practitioner(c, token);
  const bytes = Buffer.from(await file.arrayBuffer());
  const mime = evidenceType(bytes);
  const fileHash = createHash("sha256").update(bytes).digest("hex");
  const encryptedKey = process.env.MEDBOOK_V2_EVIDENCE_KEY;
  if (!encryptedKey || !/^[a-f0-9]{64}$/i.test(encryptedKey))
    throw new Error("Private evidence storage is not configured");
  const applicationId = await draftApplication(c, workspaceId);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", Buffer.from(encryptedKey, "hex"), iv);
  cipher.setAAD(Buffer.from(applicationId));
  const body = Buffer.concat([cipher.update(bytes), cipher.final()]);
  const blob = Buffer.concat([iv, cipher.getAuthTag(), body]);
  const storageKey = `${randomUUID()}.enc`;
  await putPrivateBlob(storageKey, blob);
  const trustedFixture = process.env.NODE_ENV !== "production" && process.env.MEDBOOK_V2_DEV_CLEAN_SHA256 === fileHash;
  try {
    await c.query(
      `INSERT INTO medbook_v2.credential_evidence(application_id,private_storage_key,sha256,scan_status,filename,mime_type,size_bytes)
       VALUES($1,$2,$3,$4,$5,$6,$7)`,
      [applicationId, storageKey, fileHash, trustedFixture ? "clean" : "quarantined", file.name.slice(0,120), mime, file.size]);
  } catch (error) { await deletePrivateBlob(storageKey).catch(() => {}); throw error; }
  return { applicationId, quarantined: !trustedFixture };
}
export async function submitApplication(c: PoolClient, token: string) {
  const { userId, workspaceId } = await practitioner(c, token);
  const app = await latestApplication(c, workspaceId);
  if (!app || app.status !== "draft") throw new VerificationError("conflict");
  const ready = await c.query<{ ready: boolean }>(
    `SELECT p.public_name IS NOT NULL AND p.title IS NOT NULL AND length(trim(coalesce(p.biography,'')))>=40
      AND p.profession_id IS NOT NULL
      AND EXISTS(SELECT 1 FROM medbook_v2.services s WHERE s.practitioner_id=p.id AND s.active)
      AND EXISTS(SELECT 1 FROM medbook_v2.availability_rules r WHERE r.practitioner_id=p.id)
      AND (SELECT count(*) FROM medbook_v2.credential_evidence e WHERE e.application_id=$2 AND e.scan_status='clean') >=
        COALESCE((SELECT required_clean_credentials FROM medbook_v2.verification_requirements v WHERE v.profession_id=p.profession_id),1) AS ready
     FROM medbook_v2.practitioner_workspaces p WHERE p.id=$1 FOR UPDATE`, [workspaceId, app.id]);
  if (!ready.rows[0]?.ready) throw new VerificationError("incomplete");
  await c.query("UPDATE medbook_v2.verification_applications SET status='submitted',submitted_at=now() WHERE id=$1", [app.id]);
  await c.query("UPDATE medbook_v2.practitioner_workspaces SET verification_status='submitted',publication_enabled=false WHERE id=$1", [workspaceId]);
  await c.query("INSERT INTO medbook_v2.verification_events(application_id,actor_user_id,from_status,to_status) VALUES($1,$2,'draft','submitted')", [app.id,userId]);
  return app.id;
}
export async function verifyAdminMfa(c: PoolClient, token: string, code: string) {
  const result = await c.query<{ session_id: string; user_id: string; secret_encrypted: string; last_totp_step: string }>(
    `SELECT s.id AS session_id,s.user_id,f.secret_encrypted,f.last_totp_step::text
     FROM medbook_v2.sessions s JOIN medbook_v2.admin_factors f ON f.user_id=s.user_id
     JOIN medbook_v2.users u ON u.id=s.user_id
     WHERE s.token_hash=$1 AND s.revoked_at IS NULL AND s.expires_at>now() AND u.suspended_at IS NULL
       AND EXISTS(SELECT 1 FROM medbook_v2.platform_grants g WHERE g.user_id=s.user_id)
     FOR UPDATE OF s,f`, [digest(token)]);
  if (!result.rowCount) throw new VerificationError("denied");
  const factor = result.rows[0];
  const attemptKey = digest(`admin:${factor.user_id}`);
  const attempts = await c.query<{ attempts: number; limited: boolean }>(
    "SELECT attempts,window_start>now()-interval '15 minutes' AS limited FROM medbook_v2.auth_attempts WHERE key_hash=$1", [attemptKey]);
  if (attempts.rows[0]?.limited && attempts.rows[0].attempts >= 5) throw new AuthError("limited");
  const step = verifyCode(openFactor(factor.secret_encrypted, factor.user_id), code, Number(factor.last_totp_step));
  if (step === null) {
    await c.query(`INSERT INTO medbook_v2.auth_attempts(key_hash,attempts) VALUES($1,1)
      ON CONFLICT(key_hash) DO UPDATE SET attempts=CASE WHEN medbook_v2.auth_attempts.window_start<now()-interval '15 minutes' THEN 1
        ELSE medbook_v2.auth_attempts.attempts+1 END,
      window_start=CASE WHEN medbook_v2.auth_attempts.window_start<now()-interval '15 minutes' THEN now()
        ELSE medbook_v2.auth_attempts.window_start END`, [attemptKey]);
    throw new AuthError("invalid");
  }
  await c.query("UPDATE medbook_v2.admin_factors SET last_totp_step=$2 WHERE user_id=$1", [factor.user_id, step]);
  await c.query("UPDATE medbook_v2.sessions SET admin_verified_at=now() WHERE id=$1", [factor.session_id]);
}
export async function requireAdmin(c: PoolClient, token: string, permission: "verification" | "finance" | "support" | "security" | "operations" | null = "verification") {
  const result = await c.query<{ user_id: string }>(
    `SELECT s.user_id FROM medbook_v2.sessions s JOIN medbook_v2.users u ON u.id=s.user_id
     WHERE s.token_hash=$1 AND s.revoked_at IS NULL AND s.expires_at>now()
       AND s.admin_verified_at>now()-interval '10 minutes' AND u.suspended_at IS NULL`, [digest(token)]);
  if (!result.rowCount) throw new VerificationError("mfa");
  const grant = await c.query("SELECT 1 FROM medbook_v2.platform_grants WHERE user_id=$1 AND ($2::text IS NULL OR permission=$2) LIMIT 1",
    [result.rows[0].user_id,permission]);
  if (!grant.rowCount) throw new VerificationError("denied");
  return result.rows[0].user_id;
}
export const reviewInput = z.object({ applicationId: z.uuid(), decision: z.enum(["approved","rejected","changes_requested"]), note: z.string().trim().max(2000) })
  .refine(value => value.decision === "approved" || value.note.length >= 10);
export async function reviewApplication(c: PoolClient, token: string, input: z.input<typeof reviewInput>) {
  const adminId = await requireAdmin(c, token);
  const data = reviewInput.parse(input);
  const result = await c.query<{ practitioner_id: string }>(
    "SELECT practitioner_id FROM medbook_v2.verification_applications WHERE id=$1 AND status='submitted' FOR UPDATE", [data.applicationId]);
  if (!result.rowCount) throw new VerificationError("conflict");
  if (data.decision === "approved") {
    const clean = await c.query<{ missing: number }>(
      `SELECT count(*)::int AS missing FROM medbook_v2.credential_evidence e
       WHERE e.application_id=$1 AND e.scan_status='clean' AND NOT EXISTS (
         SELECT 1 FROM medbook_v2.audit_events a WHERE a.subject_id=e.id AND a.actor_user_id=$2
           AND a.action='verification.evidence_access')`, [data.applicationId,adminId]);
    if (clean.rows[0].missing > 0) throw new VerificationError("incomplete");
    const count = await c.query<{ ready: boolean }>(`SELECT (SELECT count(*) FROM medbook_v2.credential_evidence
      WHERE application_id=$1 AND scan_status='clean') >= COALESCE((SELECT v.required_clean_credentials
      FROM medbook_v2.verification_requirements v JOIN medbook_v2.practitioner_workspaces p ON p.profession_id=v.profession_id
      WHERE p.id=$2),1) AS ready`,[data.applicationId,result.rows[0].practitioner_id]);
    if (!count.rows[0]?.ready) throw new VerificationError("incomplete");
  }
  await c.query("UPDATE medbook_v2.verification_applications SET status=$2,decision_note=$3,reviewed_by=$4,decided_at=now() WHERE id=$1",
    [data.applicationId,data.decision,data.note || null,adminId]);
  await c.query("UPDATE medbook_v2.practitioner_workspaces SET verification_status=$2,publication_enabled=false WHERE id=$1",
    [result.rows[0].practitioner_id,data.decision]);
  const notice = await c.query<{id:string}>("INSERT INTO medbook_v2.verification_events(application_id,actor_user_id,from_status,to_status,note) VALUES($1,$2,'submitted',$3,$4) RETURNING id",
    [data.applicationId,adminId,data.decision,data.note || null]);
  const owner = await c.query<{email:string}>(`SELECT u.email FROM medbook_v2.practitioner_workspaces w
    JOIN medbook_v2.users u ON u.id=w.owner_user_id WHERE w.id=$1`,[result.rows[0].practitioner_id]);
  await enqueueEmail(c,"verification",String(notice.rows[0].id),owner.rows[0].email,
    "MedBook practitioner verification update",
    `Your verification application is ${data.decision.replaceAll("_"," ")}.${data.note ? `\n\nReview note: ${data.note}` : ""}\n\nSign in to MedBook to review the next step.`);
  await c.query("INSERT INTO medbook_v2.audit_events(actor_user_id,action,subject_type,subject_id) VALUES($1,$2,'verification_application',$3)",
    [adminId,`verification.${data.decision}`,data.applicationId]);
}
export async function setPublication(c: PoolClient, token: string, enabled: boolean) {
  const { workspaceId } = await practitioner(c, token);
  const workspace = await c.query<{ verification_status: string; public_name: string | null; title: string | null;
    biography: string | null; profession_id: string | null; suspended_at: Date | null }>(
    "SELECT verification_status,public_name,title,biography,profession_id,suspended_at FROM medbook_v2.practitioner_workspaces WHERE id=$1 FOR UPDATE", [workspaceId]);
  if (!enabled) {
    await c.query("UPDATE medbook_v2.practitioner_workspaces SET publication_enabled=false WHERE id=$1", [workspaceId]);
    return;
  }
  const profile = workspace.rows[0];
  if (profile.verification_status !== "approved" || profile.suspended_at || !profile.public_name || !profile.title ||
      !profile.profession_id || (profile.biography?.trim().length ?? 0) < 40) throw new VerificationError("incomplete");
  const category = await c.query("SELECT 1 FROM medbook_v2.professions WHERE id=$1 AND active",[profile.profession_id]);
  if (!category.rowCount) throw new VerificationError("incomplete");
  const readiness = await c.query<{ services: boolean; hours: boolean }>(
    `SELECT EXISTS(SELECT 1 FROM medbook_v2.services WHERE practitioner_id=$1 AND active) AS services,
      EXISTS(SELECT 1 FROM medbook_v2.availability_rules WHERE practitioner_id=$1) AS hours`, [workspaceId]);
  if (!readiness.rows[0].services || !readiness.rows[0].hours) throw new VerificationError("incomplete");
  await c.query(
    `INSERT INTO medbook_v2.subscriptions(practitioner_id,status,trial_started_at,trial_ends_at)
     SELECT $1,'trial_active',now(),now()+make_interval(days=>trial_days) FROM medbook_v2.plans
     WHERE code='medbook-pro' AND active ON CONFLICT(practitioner_id) DO NOTHING`, [workspaceId]);
  const subscription = await c.query<{ status: string; eligible: boolean }>(
    `SELECT status,((status='trial_active' AND trial_ends_at>now()) OR
      (status='active' AND period_ends_at>now())) AS eligible FROM medbook_v2.subscriptions
     WHERE practitioner_id=$1 FOR UPDATE`, [workspaceId]);
  if (!subscription.rows[0]?.eligible) throw new VerificationError("incomplete");
  const slug = `${profile.public_name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,50) || "practitioner"}-${workspaceId.slice(0,8)}`;
  await c.query("UPDATE medbook_v2.practitioner_workspaces SET publication_enabled=true,slug=CASE WHEN slug LIKE 'pending-%' THEN $2 ELSE slug END WHERE id=$1", [workspaceId,slug]);
}
