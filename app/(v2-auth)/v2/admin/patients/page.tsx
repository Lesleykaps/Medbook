import { AuthCard } from "@/components/v2/auth-card";
import { AdminNav } from "@/components/v2/admin-nav";
import { adminPage } from "@/lib/v2/admin-page";
import { patientDirectory } from "@/lib/v2/platform-admin";
import Link from "next/link";

export const dynamic = "force-dynamic";
export default async function AdminPatients({searchParams}:{searchParams:Promise<{q?:string;filter?:string;saved?:string;error?:string}>}) {
  const query = await searchParams;
  const rows = await adminPage("support",(c,token)=>patientDirectory(c,token,query.q,query.filter));
  return <AuthCard wide eyebrow="MedBook administration" title="Patient accounts" description="Account status and appointment counts only. Private appointment details remain in the patient and practitioner workspaces."
    notice={query.saved ? "Patient action recorded." : undefined} error={query.error}>
    <AdminNav /><form className="v2-form v2-inline-form" method="get"><label>Search name or email<input name="q" defaultValue={query.q || ""} /></label>
      <label>Status<select name="filter" defaultValue={query.filter || ""}><option value="">All</option><option value="active">Active</option><option value="suspended">Suspended</option></select></label>
      <button type="submit">Filter</button></form>
    <p>{rows.length} matching patients (maximum 100 shown).</p>
    {rows.map(item=><article className="v2-review" key={item.id}><h2><Link href={`/v2/admin/patients/${item.id}`}>{item.name}</Link></h2>
      <p>{item.email} · Joined {item.created_at.toLocaleDateString("en-ZW")} · {item.appointment_count} appointments · {item.suspended_at ? "Suspended" : "Active"}</p>
      <form className="v2-form" action="/api/v2/platform/account" method="post"><input type="hidden" name="kind" value="patient" /><input type="hidden" name="id" value={item.id} />
        <input type="hidden" name="suspended" value={item.suspended_at ? "false" : "true"} />
        <label>Reason for {item.suspended_at ? "restoring" : "suspending"} this account<textarea name="note" minLength={10} maxLength={1000} required /></label>
        <button type="submit">{item.suspended_at ? "Restore account" : "Suspend account"}</button></form>
    </article>)}
  </AuthCard>;
}
