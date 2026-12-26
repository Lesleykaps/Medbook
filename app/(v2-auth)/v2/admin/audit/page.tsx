import { AuthCard } from "@/components/v2/auth-card";
import { AdminNav } from "@/components/v2/admin-nav";
import { adminPage } from "@/lib/v2/admin-page";
import { platformAudit } from "@/lib/v2/platform-admin";

export const dynamic = "force-dynamic";
const when = (date:Date) => new Intl.DateTimeFormat("en-ZW",{dateStyle:"medium",timeStyle:"short",timeZone:"Africa/Harare"}).format(date);
export default async function AdminAudit() {
  const data = await adminPage("security",platformAudit);
  return <AuthCard wide eyebrow="MedBook administration" title="Security and audit" description="Recent administrative, verification, subscription and account restriction events. Access requires the security grant and recent MFA.">
    <AdminNav /><h2>Administrative actions</h2><ul>{data.events.map(item=><li key={item.id}>{when(item.occurred_at)} · {item.actor_email || "system"} · {item.action} · {item.subject_type} {item.subject_id || ""}{item.detail && ` · ${item.detail}`}</li>)}</ul>
    <h2>Account actions and reasons</h2><ul>{data.accounts.map(item=><li key={item.id}>{when(item.created_at)} · {item.action} · {item.note}</li>)}</ul>
    <h2>Subscription events</h2><ul>{data.subscriptions.map((item,index)=><li key={index}>{when(item.created_at)} · {item.kind} · {item.practitioner_id}</li>)}</ul>
  </AuthCard>;
}
