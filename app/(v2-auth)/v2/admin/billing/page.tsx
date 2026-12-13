import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthCard } from "@/components/v2/auth-card";
import { AdminNav } from "@/components/v2/admin-nav";
import { authTransaction } from "@/lib/v2/runtime";
import { financeDashboard } from "@/lib/v2/subscription";
import { VerificationError } from "@/lib/v2/verification";

export const dynamic = "force-dynamic";
const when = (date: Date) => new Intl.DateTimeFormat("en-ZW",{dateStyle:"medium",timeStyle:"short",timeZone:"Africa/Harare"}).format(date);
export default async function AdminBilling({searchParams}:{searchParams:Promise<{saved?:string;error?:string}>}) {
  const token = (await cookies()).get("medbook_v2_session")?.value;
  if (!token) redirect("/signin");
  let data;
  try { data = await authTransaction(c => financeDashboard(c,token)); }
  catch (error) { if (error instanceof VerificationError) redirect("/v2/admin/challenge"); throw error; }
  const query = await searchParams;
  return <AuthCard wide eyebrow="MedBook administration" title="Subscription finance" description="Review payment references against the real receiving account before recording a decision. A submitted reference alone never activates access."
    notice={query.saved ? "Billing action recorded." : undefined} error={query.error}>
    <AdminNav /><p><Link href="/v2/admin">← Platform overview</Link></p>
    <h2>Payment instructions</h2><p>These instructions are shown only to practitioners with an outstanding invoice. Enter verified payment details approved for MedBook use.</p>
    <form className="v2-form" action="/api/v2/billing/configure" method="post">
      <label>Approved instructions<textarea name="instructions" minLength={20} maxLength={3000} rows={5} defaultValue={data.instructions || ""} required /></label>
      <button type="submit">Save payment instructions</button></form>
    <h2>Verification queue</h2>{data.pending.length ? data.pending.map(item=><section key={item.id} className="v2-review">
      <h3>{item.public_name || item.email}</h3><p>{item.email} · {item.invoice_number} · USD {(item.amount_minor/100).toFixed(2)}</p>
      <p><strong>Claimed reference:</strong> {item.payment_reference} · Submitted {when(item.submitted_at)}</p>
      {item.note && <p><strong>Practitioner note:</strong> {item.note}</p>}
      {item.proof_filename && <p>{item.proof_scan_status === "clean"
        ? <Link href={`/api/v2/billing/proof/${item.id}`}>Download supporting proof: {item.proof_filename}</Link>
        : <>Supporting proof: {item.proof_filename} · {item.proof_scan_status === "rejected" ? "rejected by security scan" : "awaiting security scan"}</>}</p>}
      <form className="v2-form" action="/api/v2/billing/review" method="post"><input type="hidden" name="submissionId" value={item.id} />
        <label>Decision<select name="decision"><option value="rejected">Reject</option>{(!item.proof_filename || item.proof_scan_status === "clean") &&
          <option value="approved">Approve verified payment</option>}</select></label>
        <label className="v2-check"><input type="checkbox" name="verifiedExternally" />I independently verified the payment in the receiving account</label>
        <label>Decision record<textarea name="note" minLength={10} maxLength={1000} rows={3} required /></label>
        <button type="submit">Record payment decision</button></form>
    </section>) : <p>No payment submissions await review.</p>}
    <h2>Recent invoices</h2>{data.invoices.map(item=><section className="v2-review" key={item.id}>
      <p>{item.invoice_number} · {item.public_name} · USD {(item.amount_minor/100).toFixed(2)} · {item.status} · Due {when(item.cycle_key)}</p>
      {item.status!=="paid" && <details><summary>{item.status==="void" ? "Reopen invoice" : "Void invoice"}</summary>
        <form className="v2-form" action="/api/v2/billing/adjust-invoice" method="post"><input type="hidden" name="invoiceId" value={item.id} />
          <input type="hidden" name="adjustment" value={item.status==="void" ? "reopen" : "void"} />
          <label>Administrative reason<input name="note" minLength={10} maxLength={1000} required /></label>
          <button type="submit">{item.status==="void" ? "Reopen invoice" : "Void invoice"}</button></form></details>}
    </section>)}
    <h2>Verified payments</h2><ul>{data.receipts.map(item=><li key={item.receipt_number}>{item.receipt_number} · {item.public_name} · {item.invoice_number} · {when(item.issued_at)}</li>)}</ul>
  </AuthCard>;
}
