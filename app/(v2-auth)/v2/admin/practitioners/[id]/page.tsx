import Link from "next/link";
import { AuthCard } from "@/components/v2/auth-card";
import { AdminNav } from "@/components/v2/admin-nav";
import { adminPage } from "@/lib/v2/admin-page";
import { practitionerAccountDetails } from "@/lib/v2/platform-admin";

export const dynamic = "force-dynamic";
export default async function AdminPractitionerDetail({params}:{params:Promise<{id:string}>}) {
  const {id}=await params;
  const {profile,applications,actions,billing}=await adminPage("operations",(c,token)=>practitionerAccountDetails(c,token,id));
  return <AuthCard wide eyebrow="MedBook administration" title={profile.public_name || "Practitioner account"} description="Professional status and relevant account history. Credential files remain behind the verification review gate.">
    <AdminNav /><p><Link href="/v2/admin/practitioners">← Practitioners</Link></p>
    <div className="v2-review-summary"><p>{profile.email} · {profile.title}</p><p><strong>Verification:</strong> {profile.verification_status}</p>
      <p><strong>Publication:</strong> {profile.publication_enabled ? "enabled" : "off"} · <strong>Listing:</strong> {profile.suspended_at ? "suspended" : "eligible if all other checks pass"}</p>
      <p><strong>Subscription:</strong> {profile.subscription_status || "not started"}</p><p>{profile.biography}</p></div>
    <h2>Verification history</h2>{applications.length ? <ul>{applications.map(item=><li key={item.id}>Version {item.version} · {item.status}{item.decision_note && ` · ${item.decision_note}`}</li>)}</ul> : <p>No applications.</p>}
    <h2>Account actions</h2>{actions.length ? <ul>{actions.map((item,index)=><li key={index}>{item.action} · {item.note}</li>)}</ul> : <p>No account actions.</p>}
    <h2>Subscription history</h2>{billing.length ? <ul>{billing.map((item,index)=><li key={index}>{item.kind} · {item.created_at.toLocaleDateString("en-ZW")}</li>)}</ul> : <p>No subscription events.</p>}
  </AuthCard>;
}
