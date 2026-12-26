import { createDecipheriv, createHash } from "node:crypto";
import type { Pool } from "pg";
import { scanWithClamd, type ScanVerdict } from "./clamd";
import { getPrivateBlob } from "./private-blob";

type DocumentKind = "credential" | "payment";
type Candidate = { id: string; private_storage_key?: string; proof_storage_key?: string;
  application_id?: string; sha256?: string };

function decrypt(blob: Buffer, context: string) {
  const key = process.env.MEDBOOK_V2_EVIDENCE_KEY;
  if (!key || !/^[a-f0-9]{64}$/i.test(key)) throw new Error("V2 evidence key is not configured");
  if (blob.length < 29) throw new Error("Invalid encrypted document");
  const cipher = createDecipheriv("aes-256-gcm",Buffer.from(key,"hex"),blob.subarray(0,12));
  cipher.setAAD(Buffer.from(context));
  cipher.setAuthTag(blob.subarray(12,28));
  return Buffer.concat([cipher.update(blob.subarray(28)),cipher.final()]);
}

export async function scanPendingDocuments(pool: Pool, limit = 20, onlyIds?: string[]) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new Error("Invalid scanner batch size");
  const candidates: { kind: DocumentKind; id: string }[] = [];
  const credentials = await pool.query<{ id: string }>(
    "SELECT id FROM medbook_v2.credential_evidence WHERE scan_status='quarantined' AND ($2::uuid[] IS NULL OR id=ANY($2)) ORDER BY scan_attempted_at NULLS FIRST,id LIMIT $1",[Math.ceil(limit/2),onlyIds ?? null]);
  for (const row of credentials.rows) candidates.push({kind:"credential",id:row.id});
  const proofs = await pool.query<{ id: string }>(
    "SELECT id FROM medbook_v2.payment_submissions WHERE proof_scan_status='quarantined' AND proof_storage_key IS NOT NULL AND ($2::uuid[] IS NULL OR id=ANY($2)) ORDER BY proof_scan_attempted_at NULLS FIRST,id LIMIT $1",
    [Math.max(0,limit-candidates.length),onlyIds ?? null]);
  for (const row of proofs.rows) candidates.push({kind:"payment",id:row.id});
  const results: Record<ScanVerdict,number> = {clean:0,rejected:0,quarantined:0};
  for (const item of candidates) {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const credential = item.kind === "credential";
      const table = credential ? "credential_evidence" : "payment_submissions";
      const status = credential ? "scan_status" : "proof_scan_status";
      const attemptedAt = credential ? "scan_attempted_at" : "proof_scan_attempted_at";
      const row = await client.query<Candidate>(
        `SELECT ${credential ? "id,application_id,private_storage_key,sha256" : "id,proof_storage_key"}
         FROM medbook_v2.${table} WHERE id=$1 AND ${status}='quarantined' FOR UPDATE SKIP LOCKED`,[item.id]);
      if (!row.rowCount) { await client.query("COMMIT"); continue; }
      let verdict: ScanVerdict = "quarantined";
      try {
        const candidate = row.rows[0];
        const blob = await getPrivateBlob(credential ? candidate.private_storage_key! : candidate.proof_storage_key!);
        const raw = decrypt(blob,credential ? candidate.application_id! : candidate.id);
        if (!credential || createHash("sha256").update(raw).digest("hex") === candidate.sha256)
          verdict = await scanWithClamd(raw);
      } catch { /* Unreadable or unavailable documents remain quarantined. */ }
      await client.query(`UPDATE medbook_v2.${table} SET ${status}=$2,${attemptedAt}=now() WHERE id=$1`,
        [item.id,verdict]);
      await client.query("COMMIT");
      results[verdict]++;
    } catch (error) { await client.query("ROLLBACK"); throw error; }
    finally { client.release(); }
  }
  return results;
}
