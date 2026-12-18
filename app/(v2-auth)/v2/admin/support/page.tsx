import { AuthCard } from "@/components/v2/auth-card";
import { AdminNav } from "@/components/v2/admin-nav";
import { adminPage } from "@/lib/v2/admin-page";
import { platformSupportCases } from "@/lib/v2/platform-admin";

export const dynamic = "force-dynamic";
export default async function AdminSupport({searchParams}:{searchParams:Promise<{saved?:string;error?:string}>}) {
  const query = await searchParams;
  const cases = await adminPage("support",platformSupportCases);
  return <AuthCard wide eyebrow="MedBook administration" title="Support and complaints" description="Respond to patient and practitioner cases. Do not use this view to browse private appointment records."
    notice={query.saved ? "Case update recorded." : undefined} error={query.error}>
    <AdminNav />{cases.length ? cases.map(item=><article className="v2-review" key={item.id}>
      <h2>{item.subject}</h2><p>{item.category} · {item.email} · {item.status} · {item.created_at.toLocaleDateString("en-ZW")}</p>
      <p>{item.detail}</p>{item.admin_note && <p><strong>Response:</strong> {item.admin_note}</p>}
      {item.status!=="resolved" && <form className="v2-form" action="/api/v2/platform/support" method="post"><input type="hidden" name="id" value={item.id} />
        <label>Status<select name="status"><option value="in_progress">In progress</option><option value="resolved">Resolved</option></select></label>
        <label>Response or resolution note<textarea name="note" minLength={10} maxLength={1000} rows={3} required /></label>
        <button type="submit">Save case update</button></form>}
    </article>) : <p>No support cases yet.</p>}
  </AuthCard>;
}
