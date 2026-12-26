import { AuthCard } from "@/components/v2/auth-card";
import { AdminNav } from "@/components/v2/admin-nav";
import { adminPage } from "@/lib/v2/admin-page";
import { appointmentOperations } from "@/lib/v2/platform-admin";

export const dynamic = "force-dynamic";
export default async function AdminAppointments() {
  const data = await adminPage("operations",appointmentOperations);
  return <AuthCard wide eyebrow="MedBook administration" title="Appointment operations" description="Platform activity and exceptions without patient names, guest contacts or private appointment records.">
    <AdminNav /><div className="v2-summary-grid">{data.statuses.map(item=><div key={item.status}><strong>{item.count}</strong><span>{item.status.replaceAll("_"," ")}</span></div>)}</div>
    <h2>Operational exceptions</h2><p>{data.failures.pending_overdue} pending requests past their review deadline · {data.failures.expired_requests} expired requests recorded.</p>
    <h2>Last 30 days by creation date</h2>{data.recent.length ? <ul>{data.recent.map((item,index)=><li key={index}>{item.day} · {item.status} · {item.count}</li>)}</ul> : <p>No recent appointments.</p>}
  </AuthCard>;
}
