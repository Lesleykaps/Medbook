import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthCard } from "@/components/v2/auth-card";
import { authTransaction } from "@/lib/v2/runtime";
import { practitionerBilling, remainingTrialDays, SubscriptionError } from "@/lib/v2/subscription";

export const dynamic = "force-dynamic";
const when = (date: Date) => new Intl.DateTimeFormat("en-ZW",{dateStyle:"long",timeZone:"Africa/Harare"}).format(date);
export default async function PractitionerSubscription({ searchParams }: { searchParams: Promise<{ saved?: string; kind?: string; error?: string }> }) {
  const token = (await cookies()).get("medbook_v2_session")?.value;
  if (!token) redirect("/signin");
  let data;
  try { data = await authTransaction(c => practitionerBilling(c,token)); }
  catch (error) { if (error instanceof SubscriptionError) redirect("/signin"); throw error; }
  const { subscription,invoices,payments,receipts,notices,instructions } = data;
  const query = await searchParams;
  const end = subscription?.status === "trial_active" ? subscription.trial_ends_at : subscription?.period_ends_at;
  const trialDays = remainingTrialDays(subscription);
  const entitlementActive = Boolean(subscription && ((subscription.status === "trial_active" && subscription.trial_ends_at && subscription.trial_ends_at > new Date()) ||
    (subscription.status === "active" && subscription.period_ends_at && subscription.period_ends_at > new Date())));
  const outstanding = invoices.filter(item=>item.status==="outstanding");
  const submitted = payments.filter(item=>item.status==="submitted");
  const rejected = payments.filter(item=>item.status==="rejected");
  const rejectedOutstanding = rejected.filter(item=>outstanding.some(invoice=>invoice.id===item.invoice_id));
  return <AuthCard wide eyebrow="MedBook Pro" title="Subscription" description="Your publication depends on an active trial or verified paid entitlement."
    notice={query.saved ? (query.kind === "payment" ? "Payment submitted for verification. Your access will change only after an administrator verifies it." : "Your cancellation preference was saved.") : undefined} error={query.error}>
    {subscription ? <div className="v2-review-summary"><p><strong>Plan:</strong> MedBook Pro · USD 40.00 per month after the trial</p>
      <p><strong>Access:</strong> <span className={`v2-status-pill v2-status-pill--${subscription.status}`}>{subscription.status.replaceAll("_"," ")}</span></p>
      <p><strong>New bookings and public listing:</strong> {entitlementActive ? "Available while your profile is approved and published." : "Unavailable until a verified entitlement is active. Existing appointments remain accessible."}</p>
      {submitted.length > 0 && <p className="v2-action-notice">{submitted.length} payment submission(s) await administrator review. Submission does not activate paid access.</p>}
      {rejectedOutstanding.length > 0 && <p className="v2-action-notice">A payment was rejected for an outstanding invoice. Review the decision note below and submit a corrected reference.</p>}
      {subscription.trial_started_at && <p><strong>Trial started:</strong> {when(subscription.trial_started_at)}</p>}
      {subscription.trial_ends_at && <p><strong>One-time trial ends:</strong> {when(subscription.trial_ends_at)}</p>}
      {trialDays !== null && <p><strong>Trial days remaining:</strong> {trialDays}{trialDays <= 7 ? " · Review the renewal invoice and payment instructions before expiry." : ""}</p>}
      {subscription.trial_ends_at && subscription.trial_ends_at <= new Date() && subscription.status !== "active" && <p><strong>Trial ended:</strong> Your one-time trial cannot be restarted by republishing.</p>}
      {subscription.period_ends_at && <p><strong>Paid period ends:</strong> {when(subscription.period_ends_at)}</p>}
      {subscription.status === "active" && subscription.period_ends_at && <p><strong>Next renewal:</strong> {when(subscription.period_ends_at)}</p>}
      {subscription.cancel_at_period_end && end && <p>Your entitlement is scheduled to end on {when(end)}.</p>}
      {["past_due","expired","cancelled","payment_pending"].includes(subscription.status) && <p>Your profile is hidden from public discovery and cannot receive new bookings until a verified entitlement is active.</p>}
    </div> : <p>Your one-time trial starts when your approved profile is first published.</p>}
    <h2>Outstanding invoices · {outstanding.length}</h2>
    {outstanding.length ? outstanding.map(item=><section key={item.id} className="v2-review">
      <p><strong>{item.invoice_number}</strong> · USD {(item.amount_minor/100).toFixed(2)} · Due {when(item.cycle_key)}</p>
      {instructions ? <><p><strong>Payment instructions</strong></p><p className="v2-instructions">{instructions}</p>
        {subscription?.cancel_at_period_end ? <p>Remove the scheduled cancellation before submitting a payment for another period.</p>
        : payments.some(payment=>payment.invoice_id===item.id && payment.status==="submitted") ? <p>Payment submitted. Administrator review is pending; your entitlement has not changed.</p>
        : <form className="v2-form" action="/api/v2/billing/submit" method="post" encType="multipart/form-data">
          <input type="hidden" name="invoiceId" value={item.id} />
          <label>Payment reference<input name="reference" minLength={6} maxLength={120} required /></label>
          <label>Payment details for review (optional)<textarea name="note" maxLength={1000} rows={3} /></label>
          <label>Supporting proof (optional PDF, PNG or JPEG, up to 2 MB)<input name="proof" type="file" accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg" /></label>
          <button type="submit">Submit payment for verification</button></form>}</>
      : <p>Payment instructions have not been configured. You cannot submit payment until MedBook administration provides them.</p>}
    </section>) : <p>No outstanding invoice. Renewal invoices appear seven days before your period ends.</p>}
    <h2>Payment submissions · {payments.length}</h2>{payments.length ? <ul className="v2-billing-list">{payments.map(item=><li key={item.id}><strong>{item.payment_reference}</strong><span className={`v2-status-pill v2-status-pill--${item.status}`}>{item.status}</span><p>Submitted {when(item.submitted_at)}{item.review_note ? ` · Reviewer note: ${item.review_note}` : ""}</p></li>)}</ul> : <p>No payment submissions yet.</p>}
    <h2>Verified receipts</h2>{receipts.length ? <ul className="v2-billing-list">{receipts.map(item=><li key={item.id}>
      <Link href={`/v2/pro/subscription/receipts/${item.id}`}>{item.receipt_number}</Link> · {when(item.period_starts_at)} to {when(item.period_ends_at)}
    </li>)}</ul> : <p>No verified payments yet.</p>}
    <h2>Billing reminders</h2>{notices.length ? <ul>{notices.map(item=><li key={item.id}>{item.kind.replaceAll("_"," ")} · {when(item.created_at)}</li>)}</ul> : <p>No billing reminders yet.</p>}
    {subscription && ["trial_active","active"].includes(subscription.status) && end && end > new Date() &&
      <form className="v2-form" action="/api/v2/subscription/cancel" method="post">
        <input type="hidden" name="cancel" value={subscription.cancel_at_period_end ? "false" : "true"} />
        <button type="submit">{subscription.cancel_at_period_end ? "Remove scheduled cancellation" : "Schedule cancellation at period end"}</button>
      </form>}
    <p>Paid activation and renewal require verified billing reconciliation; this page cannot mark a payment as received.</p>
    <p><Link href="/v2/pro">← Workspace</Link></p>
  </AuthCard>;
}
