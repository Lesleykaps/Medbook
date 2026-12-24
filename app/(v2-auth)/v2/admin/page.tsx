import { AuthCard } from "@/components/v2/auth-card";
import Link from "next/link";
import { AdminNav } from "@/components/v2/admin-nav";
import { adminPage } from "@/lib/v2/admin-page";
import { platformOverview } from "@/lib/v2/platform-admin";

export const dynamic = "force-dynamic";
export default async function PlatformOverview() {
  const {metrics:m,projectedMrrMinor} = await adminPage(null,platformOverview);
  const items = [
    ["Registered patients",m.patients],["Registered practitioners",m.practitioners],
    ["Pending verification",m.pending_verification],["Approved practitioners",m.approved],
    ["Published practitioners",m.published],["Suspended practitioners",m.suspended_practitioners],
    ["Active trials",m.active_trials],["Active paid subscriptions",m.active_paid],
    ["Ended entitlements",m.ended_entitlements],["Total appointments",m.appointments],
    ["Upcoming appointments",m.upcoming],["Open support cases",m.open_support],
    ["Pending payment reviews",m.pending_payments],
  ] as const;
  return <AuthCard wide eyebrow="MedBook administration" title="Platform overview" description="Verification, payment and support priorities across MedBook.">
    <AdminNav />
    <div className="v2-admin-priorities"><Link href="/v2/admin/verification"><strong>{m.pending_verification}</strong><span>Verification applications to review →</span></Link><Link href="/v2/admin/billing"><strong>{m.pending_payments}</strong><span>Payment submissions to review →</span></Link><Link href="/v2/admin/support"><strong>{m.open_support}</strong><span>Open support cases →</span></Link></div>
    <div className="v2-summary-grid">{items.map(([label,value])=><div key={label}><strong>{value}</strong><span>{label}</span></div>)}</div>
    <div className="v2-review-summary"><p><strong>Projected monthly recurring revenue:</strong> USD {(projectedMrrMinor/100).toFixed(2)} from currently entitled paid subscriptions.</p>
      <p><strong>Actual verified subscription payments:</strong> USD {(m.actual_received_minor/100).toFixed(2)} cumulative, based only on approved receipts.</p></div>
  </AuthCard>;
}
