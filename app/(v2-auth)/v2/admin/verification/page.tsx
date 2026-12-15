import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthCard } from "@/components/v2/auth-card";
import { AdminNav } from "@/components/v2/admin-nav";
import { authTransaction } from "@/lib/v2/runtime";
import { requireAdmin, VerificationError } from "@/lib/v2/verification";

export const dynamic = "force-dynamic";
export default async function VerificationQueue({ searchParams }: { searchParams: Promise<{ error?: string; reviewed?: string }> }) {
  const token = (await cookies()).get("medbook_v2_session")?.value;
  if (!token) redirect("/signin");
  let rows: { id: string; version: number; public_name: string | null; title: string | null; biography: string | null; profession: string | null; prior_note: string | null; email: string; status: string; submitted_at: Date | null;
    evidence_count: number; evidence: { id: string; filename: string; scan_status: string }[];
    history: { version: number; status: string; decision_note: string | null; decided_at: string | null }[] }[];
  try {
    rows = await authTransaction(async c => {
      await requireAdmin(c, token);
      const result = await c.query<typeof rows[number]>(
        `SELECT a.id,a.version,a.status,a.submitted_at,p.public_name,p.title,p.biography,f.name AS profession,u.email,
           (SELECT prev.decision_note FROM medbook_v2.verification_applications prev WHERE prev.practitioner_id=a.practitioner_id AND prev.version<a.version ORDER BY prev.version DESC LIMIT 1) AS prior_note,
           (SELECT count(*)::int FROM medbook_v2.credential_evidence e WHERE e.application_id=a.id AND e.scan_status='clean') AS evidence_count,
           COALESCE((SELECT jsonb_agg(jsonb_build_object('id',e.id,'filename',e.filename,'scan_status',e.scan_status) ORDER BY e.uploaded_at DESC) FROM medbook_v2.credential_evidence e WHERE e.application_id=a.id),'[]'::jsonb) AS evidence,
           COALESCE((SELECT jsonb_agg(jsonb_build_object('version',prev.version,'status',prev.status,'decision_note',prev.decision_note,'decided_at',prev.decided_at) ORDER BY prev.version DESC)
             FROM medbook_v2.verification_applications prev WHERE prev.practitioner_id=a.practitioner_id AND prev.version<a.version),'[]'::jsonb) AS history
         FROM medbook_v2.verification_applications a JOIN medbook_v2.practitioner_workspaces p ON p.id=a.practitioner_id
         JOIN medbook_v2.users u ON u.id=p.owner_user_id
         LEFT JOIN medbook_v2.professions f ON f.id=p.profession_id
         WHERE a.status='submitted' ORDER BY a.submitted_at,a.id`);
      return result.rows;
    });
  } catch (error) {
    if (error instanceof VerificationError) redirect("/v2/admin/challenge");
    throw error;
  }
  const query = await searchParams;
  return <AuthCard wide eyebrow="MedBook administration" title="Verification queue" description="Review each independent practitioner's application and scanned evidence before making an audited decision." error={query.error} notice={query.reviewed ? "Your decision was recorded." : undefined}>
    <AdminNav />
    {rows.length ? rows.map(item => <article key={item.id} className="v2-review">
      <h2>{item.public_name || item.email}</h2>
      <p><strong>{item.title || "Professional title missing"}</strong> · {item.profession || "Profession missing"}</p>
      <p>{item.email} · Application version {item.version} · Submitted {item.submitted_at ? item.submitted_at.toLocaleString("en-ZW",{timeZone:"Africa/Harare"}) : "date unavailable"}</p>
      {item.prior_note && <p className="v2-note"><strong>Previous reviewer feedback:</strong> {item.prior_note}</p>}
      <details><summary>Review professional profile</summary><p>{item.biography || "Biography missing"}</p></details>
      <h3>Credentials · {item.evidence_count} clean</h3>
      {item.evidence.length ? <ul>{item.evidence.map(file => <li key={file.id}>{file.scan_status === "clean" ? <Link href={`/api/v2/verification/evidence/${file.id}`}>Review {file.filename}</Link> : file.filename} · <span className="v2-status-pill">{file.scan_status.replaceAll("_"," ")}</span></li>)}</ul> : <p>No credentials uploaded for this version.</p>}
      {item.history.length > 0 && <details><summary>Application history · {item.history.length} previous version(s)</summary><ol className="v2-event-list">{item.history.map(previous => <li key={previous.version}><strong>Version {previous.version} · {previous.status.replaceAll("_"," ")}</strong><span>{previous.decision_note || "No reviewer note"}</span></li>)}</ol></details>}
      <form className="v2-form" action="/api/v2/verification/review" method="post">
        <input type="hidden" name="applicationId" value={item.id} />
        <label>Decision<select name="decision"><option value="changes_requested">Request corrections</option><option value="approved">Approve</option><option value="rejected">Reject</option></select></label>
        <label>Decision note<textarea name="note" rows={4} maxLength={2000} /></label>
        <button type="submit">Record decision</button>
      </form>
    </article>) : <p>No submitted applications are waiting for review.</p>}
  </AuthCard>;
}
