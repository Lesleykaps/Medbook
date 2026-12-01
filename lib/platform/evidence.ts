import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  hkdfSync,
  timingSafeEqual,
  randomBytes,
  randomUUID,
} from "node:crypto";
import { createConnection } from "node:net";
import type { PoolClient } from "pg";
import { transaction } from "../booking/service-database";
import {
  assertOperator,
  durableDenial,
  platformAudit,
  type Operator,
} from "./identity";
import {
  VerificationError,
  type EvidenceFile,
  type EvidenceItem,
} from "./verification-types";

const maxBytes = 32768;
const sha = (value: string | Uint8Array) =>
  createHash("sha256").update(value).digest("hex");
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function fictionalEvidenceMode() {
  if (
    process.env.MEDBOOK_EVIDENCE_SCANNER !== "fixture" ||
    process.env.VERCEL ||
    process.env.MEDBOOK_LOCAL_PREVIEW !== "1"
  )
    return false;
  try {
    return ["127.0.0.1", "localhost", "[::1]"].includes(
      new URL(process.env.DATABASE_URL || "").hostname,
    );
  } catch {
    return false;
  }
}
export function fixtureEvidenceText(reference: string) {
  if (!/^FICTIONAL-[A-Z0-9-]{1,40}$/.test(reference))
    throw new Error("Use a fictional registry reference.");
  return [
    "MedBook fictional registry extract",
    "Reference: " + reference,
    "For local rehearsal only.",
    "",
  ].join("\n");
}
function evidenceKey(purpose = "platform/credential-evidence/v1") {
  const key = process.env.MEDBOOK_PLATFORM_KEY;
  if (!key || !/^[a-f\d]{64}$/i.test(key))
    throw new VerificationError("Evidence storage is unavailable.");
  return Buffer.from(
    hkdfSync("sha256", Buffer.from(key, "hex"), Buffer.alloc(0), purpose, 32),
  );
}
function encrypt(raw: Buffer, id: string) {
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", evidenceKey(), iv);
  cipher.setAAD(Buffer.from(id));
  const data = Buffer.concat([cipher.update(raw), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]);
}
function decrypt(raw: Buffer, id: string, digest: string) {
  const decipher = createDecipheriv(
    "aes-256-gcm",
    evidenceKey(),
    raw.subarray(0, 12),
  );
  decipher.setAAD(Buffer.from(id));
  decipher.setAuthTag(raw.subarray(12, 28));
  const data = Buffer.concat([
    decipher.update(raw.subarray(28)),
    decipher.final(),
  ]);
  if (sha(data) !== digest)
    throw new VerificationError("Evidence integrity could not be confirmed.");
  return data;
}
type Scan = { status: EvidenceItem["status"]; scanner: string };
const unavailable: Scan = {
  status: "quarantined",
  scanner: "awaiting_scanner",
};
async function scanEvidence(bytes: Buffer): Promise<Scan> {
  if (fictionalEvidenceMode()) {
    const ref = /\nReference: (FICTIONAL-[A-Z0-9-]{1,40})\n/.exec(
      bytes.toString("utf8"),
    )?.[1];
    const clean = Boolean(
      ref && bytes.equals(Buffer.from(fixtureEvidenceText(ref))),
    );
    return {
      status: clean ? "clean" : "rejected",
      scanner: "fictional_structured_record",
    };
  }
  if (process.env.MEDBOOK_EVIDENCE_SCANNER !== "clamd") return unavailable;
  const port = Number(process.env.MEDBOOK_CLAMD_PORT || 3310);
  if (!Number.isInteger(port) || port < 1 || port > 65535) return unavailable;
  // Clamd INSTREAM uses an unauthenticated socket. Keep its network endpoint on loopback.
  return new Promise<Scan>((resolve) => {
    const socket = createConnection({ host: "127.0.0.1", port });
    let reply = Buffer.alloc(0),
      done = false;
    const finish = (result: Scan) => {
      if (!done) {
        done = true;
        clearTimeout(deadline);
        socket.destroy();
        resolve(result);
      }
    };
    const deadline = setTimeout(() => finish(unavailable), 2500);
    socket.once("error", () => finish(unavailable));
    socket.once("close", () => finish(unavailable));
    socket.once("connect", () => {
      const size = Buffer.alloc(4);
      size.writeUInt32BE(bytes.length);
      socket.write(
        Buffer.concat([
          Buffer.from("zINSTREAM\0"),
          size,
          bytes,
          Buffer.alloc(4),
        ]),
      );
    });
    socket.on("data", (part: Buffer) => {
      if (reply.length + part.length > 4096) return finish(unavailable);
      reply = Buffer.concat([reply, part]);
      const end = reply.indexOf(0);
      if (end < 0) return;
      const verdict = reply.toString("utf8", 0, end);
      if (verdict === "stream: OK")
        return finish({ status: "clean", scanner: "clamd" });
      if (/^stream: .+ FOUND$/.test(verdict))
        return finish({ status: "rejected", scanner: "clamd" });
      finish(unavailable);
    });
  });
}
export async function storeEvidence(
  c: PoolClient,
  caseId: string,
  file: EvidenceFile,
) {
  const bytes = Buffer.from(file.bytes);
  if (
    file.type.toLowerCase() !== "text/plain" ||
    !/^[a-z\d][a-z\d _-]{0,58}\.txt$/i.test(file.name) ||
    bytes.length < 1 ||
    bytes.length > maxBytes
  )
    throw new VerificationError(
      "Choose a plain-text registry extract up to 32 KB with a simple .txt filename.",
    );
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new VerificationError("Use a UTF-8 plain-text extract.");
  }
  if (
    !text.trim() ||
    Array.from(text).some((ch) => {
      const n = ch.codePointAt(0)!;
      return (
        (n < 32 && ![9, 10, 13].includes(n)) ||
        (n >= 127 && n <= 159) ||
        ch === "<" ||
        ch === ">"
      );
    })
  )
    throw new VerificationError(
      "Use plain text containing only the relevant registry entry.",
    );
  const id = randomUUID(),
    ciphertext = encrypt(bytes, id);
  // The record starts in private quarantine and every readable document has a positive scan verdict.
  await c.query(
    "INSERT INTO platform_evidence(id,case_id,name,encrypted,digest,bytes_count,status,scanner) VALUES($1,$2,$3,$4,$5,$6,'quarantined','awaiting_scanner')",
    [id, caseId, file.name, ciphertext, sha(bytes), bytes.length],
  );
  const result = await scanEvidence(bytes);
  if (result.status === "rejected")
    throw new VerificationError(
      "The evidence check rejected this file. Choose a valid plain-text registry extract.",
    );
  await c.query(
    "UPDATE platform_evidence SET status=$2,scanner=$3 WHERE id=$1",
    [id, result.status, result.scanner],
  );
  return id;
}
function ticketSignature(nonce: string, caseId: string, actor: Operator) {
  return createHmac("sha256", evidenceKey("platform/evidence-ticket/v1"))
    .update([nonce, caseId, actor.id, actor.sessionId].join("/"))
    .digest("base64url");
}
async function denied(
  actor: Operator,
  caseId?: string,
  reason = "evidence_unavailable",
): Promise<never> {
  await durableDenial({
    operatorId: actor.id,
    action: "verification.evidence",
    target: caseId && uuid.test(caseId) ? caseId : null,

    reason,
  });
  throw new VerificationError(
    "This evidence is unavailable. Open its case to request access.",
  );
}
export async function issueEvidenceTicket(
  actor: Operator,
  caseId: string,
  evidenceId: string,
) {
  const issued = await transaction(async (c) => {
    const workspaces = await assertOperator(
      c,
      actor,
      "verification",
      undefined,
      true,
    );
    if (!uuid.test(caseId) || !uuid.test(evidenceId)) return null;
    const {
      rows: [ev],
    } = await c.query(
      `SELECT e.*,v.workspace_id FROM platform_evidence e JOIN platform_verification_cases v ON v.id=e.case_id
      WHERE e.id=$1 AND e.case_id=$2 AND e.submitted_at IS NOT NULL AND v.workspace_id=ANY($3::uuid[]) AND v.state<>'draft' FOR UPDATE OF e`,
      [evidenceId, caseId, workspaces],
    );
    if (!ev) return null;
    if (ev.status === "quarantined") {
      const checked = await scanEvidence(
        decrypt(ev.encrypted, ev.id, ev.digest),
      );
      await c.query(
        "UPDATE platform_evidence SET status=$2,scanner=$3 WHERE id=$1",
        [ev.id, checked.status, checked.scanner],
      );
      await platformAudit(c, {
        operatorId: actor.id,
        workspace: ev.workspace_id,
        action: "verification.evidence_rescan",
        target: ev.id,
        reason: checked.status,
      });
      ev.status = checked.status;
    }
    if (ev.status !== "clean") return null;
    const nonce = randomBytes(32).toString("base64url");
    const token = nonce + "." + ticketSignature(nonce, caseId, actor);
    await c.query(
      "INSERT INTO platform_evidence_tickets(digest,evidence_id,operator_id,session_id,valid_until) VALUES($1,$2,$3,$4,clock_timestamp()+interval '120 seconds')",
      [sha(token), ev.id, actor.id, actor.sessionId],
    );
    await platformAudit(c, {
      operatorId: actor.id,
      workspace: ev.workspace_id,
      action: "verification.evidence_ticket",
      target: ev.id,
      reason: "case_review",
    });
    return token;
  });
  return issued ?? denied(actor, caseId);
}
export async function readEvidenceTicket(
  actor: Operator,
  token: string,
  caseId: string,
) {
  const result = await transaction(async (c) => {
    const workspaces = await assertOperator(
      c,
      actor,
      "verification",
      undefined,
      true,
    );
    if (!uuid.test(caseId) || !/^[\w-]{43}\.[\w-]{43}$/.test(token))
      return null;
    const [nonce, signature] = token.split(".");
    if (
      !timingSafeEqual(
        Buffer.from(signature),
        Buffer.from(ticketSignature(nonce, caseId, actor)),
      )
    )
      return null;
    const {
      rows: [ev],
    } = await c.query(
      `UPDATE platform_evidence_tickets t SET used_at=clock_timestamp()
      FROM platform_evidence e JOIN platform_verification_cases v ON v.id=e.case_id
      WHERE t.digest=$1 AND t.operator_id=$2 AND t.session_id=$3 AND e.case_id=$4 AND v.workspace_id=ANY($5::uuid[])
        AND v.state<>'draft' AND e.submitted_at IS NOT NULL AND t.evidence_id=e.id AND e.status='clean' AND t.used_at IS NULL AND t.valid_until>clock_timestamp()
      RETURNING e.id,e.encrypted,e.digest,e.name,v.workspace_id`,
      [sha(token), actor.id, actor.sessionId, caseId, workspaces],
    );
    if (!ev) return null;
    const bytes = decrypt(ev.encrypted, ev.id, ev.digest);
    await platformAudit(c, {
      operatorId: actor.id,
      workspace: ev.workspace_id,
      action: "verification.evidence_read",
      target: ev.id,
      reason: "case_review",
    });
    return { bytes, name: ev.name as string, type: "text/plain" } as const;
  });
  return result ?? denied(actor, caseId);
}
