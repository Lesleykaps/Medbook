import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import type { PoolClient } from "pg";
import { requireAdmin } from "./verification";

function storage() {
  const key = process.env.MEDBOOK_V2_EVIDENCE_KEY;
  const directory = process.env.MEDBOOK_V2_EVIDENCE_DIR;
  if (!key || !/^[a-f0-9]{64}$/i.test(key) || !directory || !path.isAbsolute(directory)) throw new Error("Private payment evidence storage is not configured");
  return { key: Buffer.from(key,"hex"), directory };
}
function mime(bytes: Buffer) {
  if (bytes.subarray(0,5).toString() === "%PDF-") return "application/pdf";
  if (bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) return "image/png";
  if (bytes[0]===0xff && bytes[1]===0xd8 && bytes[2]===0xff) return "image/jpeg";
  throw new Error("Unsupported payment proof type");
}
export async function storePaymentProof(file: File, submissionId: string) {
  if (file.size < 10 || file.size > 2_000_000) throw new Error("Invalid payment proof size");
  const bytes = Buffer.from(await file.arrayBuffer());
  const type = mime(bytes);
  const {key,directory} = storage();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm",key,iv);
  cipher.setAAD(Buffer.from(submissionId));
  const body = Buffer.concat([cipher.update(bytes),cipher.final()]);
  const blob = Buffer.concat([iv,cipher.getAuthTag(),body]);
  const storageKey = `payment-${randomUUID()}.enc`;
  await mkdir(directory,{recursive:true,mode:0o700});
  await writeFile(path.join(directory,storageKey),blob,{flag:"wx",mode:0o600});
  return { storageKey, filename:file.name.slice(0,120), mimeType:type, size:bytes.length };
}
export async function removePaymentProof(storageKey: string) {
  const { directory } = storage();
  await unlink(path.join(directory,storageKey)).catch(()=>{});
}
export async function readPaymentProof(c: PoolClient, token: string, submissionId: string) {
  const adminId = await requireAdmin(c,token,"finance");
  const result = await c.query<{ proof_storage_key: string | null; proof_filename: string | null }>(
    "SELECT proof_storage_key,proof_filename FROM medbook_v2.payment_submissions WHERE id=$1",[submissionId]);
  const row = result.rows[0];
  if (!row?.proof_storage_key) return null;
  const {key,directory} = storage();
  const blob = await readFile(path.join(directory,row.proof_storage_key));
  const decipher = createDecipheriv("aes-256-gcm",key,blob.subarray(0,12));
  decipher.setAAD(Buffer.from(submissionId));
  decipher.setAuthTag(blob.subarray(12,28));
  const bytes = Buffer.concat([decipher.update(blob.subarray(28)),decipher.final()]);
  await c.query("INSERT INTO medbook_v2.audit_events(actor_user_id,action,subject_type,subject_id) VALUES($1,'billing.proof_access','payment_submission',$2)",[adminId,submissionId]);
  return { bytes, filename:row.proof_filename || "payment-proof" };
}
