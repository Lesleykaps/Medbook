import { createDecipheriv } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextRequest } from "next/server";
import { authTransaction } from "@/lib/v2/runtime";
import { requireAdmin, VerificationError } from "@/lib/v2/verification";

export const runtime = "nodejs";
export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") return new Response(null, { status: 403 });
  const token = request.cookies.get("medbook_v2_session")?.value;
  if (!token) return new Response(null, { status: 401 });
  const { id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response(null, { status: 404 });
  try {
    const evidence = await authTransaction(async c => {
      const adminId = await requireAdmin(c, token);
      const result = await c.query<{ application_id: string; private_storage_key: string; mime_type: string; filename: string }>(
        "SELECT application_id,private_storage_key,mime_type,filename FROM medbook_v2.credential_evidence WHERE id=$1 AND scan_status='clean'", [id]);
      if (result.rowCount) await c.query(
        "INSERT INTO medbook_v2.audit_events(actor_user_id,action,subject_type,subject_id) VALUES($1,'verification.evidence_access','credential_evidence',$2)",
        [adminId,id]);
      return result.rows[0] ?? null;
    });
    if (!evidence) return new Response(null, { status: 404 });
    const key = process.env.MEDBOOK_V2_EVIDENCE_KEY;
    const directory = process.env.MEDBOOK_V2_EVIDENCE_DIR;
    if (!key || !/^[0-9a-f]{64}$/i.test(key) || !directory || !path.isAbsolute(directory) ||
        !/^[0-9a-f-]{36}\.enc$/i.test(evidence.private_storage_key)) throw new Error("Evidence storage unavailable");
    const blob = await readFile(path.join(directory, evidence.private_storage_key));
    const decipher = createDecipheriv("aes-256-gcm", Buffer.from(key,"hex"), blob.subarray(0,12));
    decipher.setAAD(Buffer.from(evidence.application_id));
    decipher.setAuthTag(blob.subarray(12,28));
    const content = Buffer.concat([decipher.update(blob.subarray(28)),decipher.final()]);
    return new Response(new Uint8Array(content), { headers: {
      "Content-Type": evidence.mime_type,
      "Content-Disposition": `attachment; filename="credential.${evidence.mime_type === "application/pdf" ? "pdf" : evidence.mime_type === "image/png" ? "png" : "jpg"}"`,
      "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer",
    } });
  } catch (error) {
    if (error instanceof VerificationError) return new Response(null, { status: 403 });
    return new Response("Evidence is temporarily unavailable.", { status: 503 });
  }
}
