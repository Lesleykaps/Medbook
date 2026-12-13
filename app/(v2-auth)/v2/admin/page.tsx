import { AuthCard } from "@/components/v2/auth-card";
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
  return <AuthCard wide eyebrow="Cipher Technologies · MedBook" title="Platform overview" description="Live V2 counts from the isolated application database. Access to each operational area is permission-scoped and requires recent MFA.">
    <AdminNav />
    <div className="v2-summary-grid">{items.map(([label,value])=><div key={label}><strong>{value}</strong><span>{label}</span></div>)}</div>
    <div className="v2-review-summary"><p><strong>Projected monthly recurring revenue:</strong> USD {(projectedMrrMinor/100).toFixed(2)} from currently entitled paid subscriptions.</p>
      <p><strong>Actual verified subscription payments:</strong> USD {(m.actual_received_minor/100).toFixed(2)} cumulative, based only on approved receipts.</p></div>
  </AuthCard>;
}
