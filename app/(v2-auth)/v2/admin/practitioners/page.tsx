import { AuthCard } from "@/components/v2/auth-card";
import { AdminNav } from "@/components/v2/admin-nav";
import { adminPage } from "@/lib/v2/admin-page";
import { practitionerDirectory } from "@/lib/v2/platform-admin";
import Link from "next/link";

export const dynamic = "force-dynamic";
export default async function AdminPractitioners({searchParams}:{searchParams:Promise<{q?:string;filter?:string;page?:string;saved?:string;error?:string}>}) {
  const query = await searchParams;
  const page = Math.min(Math.max(Number.parseInt(query.page || "1",10) || 1,1),10000);
  const results = await adminPage("operations",(c,token)=>practitionerDirectory(c,token,query.q,query.filter,page));
  const rows = results.slice(0,100);
  const pageUrl = (number: number) => `/v2/admin/practitioners?${new URLSearchParams({q:query.q || "",filter:query.filter || "",page:String(number)})}`;
  return <AuthCard wide eyebrow="MedBook administration" title="Practitioners" description="Review professional profiles, verification, publication and subscription state. Suspension hides a listing and blocks new bookings."
    notice={query.saved ? "Practitioner action recorded." : undefined} error={query.error}>
    <AdminNav /><form className="v2-form v2-inline-form" method="get"><label>Search name or email<input name="q" defaultValue={query.q || ""} /></label>
      <label>Status<select name="filter" defaultValue={query.filter || ""}><option value="">All</option><option value="submitted">Awaiting verification</option><option value="approved">Approved</option><option value="suspended">Suspended</option><option value="trial_active">Trial</option><option value="active">Paid</option><option value="expired">Expired</option></select></label>
      <button type="submit">Filter</button></form>
    <p role="status">Showing {rows.length} practitioners on page {page}.</p>
    {rows.length === 0 && <div className="v2-empty"><h2>No practitioners found</h2><p>Try another name or status.</p><Link href="/v2/admin/practitioners">Clear filters</Link></div>}
    {rows.map(item=><article className="v2-review" key={item.id}><h2><Link href={`/v2/admin/practitioners/${item.id}`}>{item.public_name || item.email}</Link></h2>
      <p>{item.email} · {item.title || "Profile incomplete"}</p>
      <div className="v2-status-row"><span className="v2-status-pill">Verification: {item.verification_status.replaceAll("_"," ")}</span><span className="v2-status-pill">Listing: {item.publication_enabled ? "on" : "off"}</span><span className="v2-status-pill">Plan: {item.subscription_status?.replaceAll("_"," ") || "not started"}</span><span className="v2-status-pill">Account: {item.suspended_at || item.user_suspended_at ? "suspended" : "active"}</span></div>
      <p><strong>Appointments:</strong> {item.appointment_count} · <strong>Joined:</strong> {item.created_at.toLocaleDateString("en-ZW")}</p>
      <details><summary>Professional biography</summary><p>{item.biography || "No biography yet."}</p></details>
      <details><summary>{item.suspended_at ? "Restore listing" : "Suspend listing"}</summary><form className="v2-form" action="/api/v2/platform/account" method="post"><input type="hidden" name="kind" value="practitioner" /><input type="hidden" name="id" value={item.id} />
        <input type="hidden" name="suspended" value={item.suspended_at ? "false" : "true"} />
        <label>Reason for {item.suspended_at ? "restoring" : "suspending"} this listing<textarea name="note" minLength={10} maxLength={1000} required /></label>
        <button type="submit">{item.suspended_at ? "Restore listing" : "Suspend listing"}</button></form></details>
      <details><summary>Moderate public name</summary><form className="v2-form" action="/api/v2/platform/account" method="post">
        <input type="hidden" name="kind" value="moderate" /><input type="hidden" name="id" value={item.id} />
        <label>Public name<input name="publicName" defaultValue={item.public_name || ""} minLength={2} maxLength={160} required /></label>
        <label>Moderation reason<textarea name="note" minLength={10} maxLength={1000} required /></label>
        <button type="submit">Save moderated name</button></form></details>
    </article>)}
    <nav className="v2-pagination" aria-label="Practitioner directory pages">{page > 1 && <Link href={pageUrl(page-1)}>← Previous page</Link>}{results.length > 100 && <Link href={pageUrl(page+1)}>Next page →</Link>}</nav>
  </AuthCard>;
}
