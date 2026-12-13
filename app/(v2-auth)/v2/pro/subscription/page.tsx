import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthCard } from "@/components/v2/auth-card";
import { authTransaction } from "@/lib/v2/runtime";
import { subscriptionForPractitioner } from "@/lib/v2/subscription";

export const dynamic = "force-dynamic";
const when = (date: Date) => new Intl.DateTimeFormat("en-ZW",{dateStyle:"long",timeZone:"Africa/Harare"}).format(date);
export default async function PractitionerSubscription({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string }> }) {
  const token = (await cookies()).get("medbook_v2_session")?.value;
  if (!token) redirect("/signin");
  const { subscription } = await authTransaction(c => subscriptionForPractitioner(c,token));
  const query = await searchParams;
  const end = subscription?.status === "trial_active" ? subscription.trial_ends_at : subscription?.period_ends_at;
  return <AuthCard eyebrow="MedBook Pro" title="Subscription" description="Your publication depends on an active trial or verified paid entitlement."
    notice={query.saved ? "Your cancellation preference was saved." : undefined} error={query.error}>
    {subscription ? <div className="v2-review-summary"><p><strong>Plan:</strong> MedBook Pro · USD 40.00 per month after the trial</p>
      <p><strong>Status:</strong> {subscription.status.replaceAll("_"," ")}</p>
      {subscription.trial_ends_at && <p><strong>One-time trial ends:</strong> {when(subscription.trial_ends_at)}</p>}
      {subscription.period_ends_at && <p><strong>Paid period ends:</strong> {when(subscription.period_ends_at)}</p>}
      {subscription.cancel_at_period_end && end && <p>Your entitlement is scheduled to end on {when(end)}.</p>}
      {["past_due","expired","cancelled","payment_pending"].includes(subscription.status) && <p>Your profile is hidden from public discovery and cannot receive new bookings until a verified entitlement is active.</p>}
    </div> : <p>Your one-time trial starts when your approved profile is first published.</p>}
    {subscription && ["trial_active","active"].includes(subscription.status) && end && end > new Date() &&
      <form className="v2-form" action="/api/v2/subscription/cancel" method="post">
        <input type="hidden" name="cancel" value={subscription.cancel_at_period_end ? "false" : "true"} />
        <button type="submit">{subscription.cancel_at_period_end ? "Remove scheduled cancellation" : "Schedule cancellation at period end"}</button>
      </form>}
    <p>Paid activation and renewal require verified billing reconciliation; this page cannot mark a payment as received.</p>
    <p><Link href="/v2/pro">← Workspace</Link></p>
  </AuthCard>;
}
