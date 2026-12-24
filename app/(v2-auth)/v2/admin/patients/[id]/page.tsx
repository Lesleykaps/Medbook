import Link from "next/link";
import { AuthCard } from "@/components/v2/auth-card";
import { AdminNav } from "@/components/v2/admin-nav";
import { adminPage } from "@/lib/v2/admin-page";
import { patientAccountDetails } from "@/lib/v2/platform-admin";

export const dynamic = "force-dynamic";
export default async function AdminPatientDetail({params}:{params:Promise<{id:string}>}) {
  const {id}=await params;
  const {profile,actions,cases}=await adminPage("support",(c,token)=>patientAccountDetails(c,token,id));
  return <AuthCard wide eyebrow="MedBook administration" title={profile.name} description="Patient account support without private appointment records.">
    <AdminNav /><p><Link href="/v2/admin/patients">← Patients</Link></p>
    <div className="v2-review-summary"><p>{profile.email} · {profile.suspended_at ? "suspended" : "active"}</p>
      <p>Registered {profile.created_at.toLocaleDateString("en-ZW")} · {profile.appointment_count} appointments</p></div>
    <h2>Account history</h2>{actions.length ? <ul>{actions.map((item,index)=><li key={index}>{item.action} · {item.note}</li>)}</ul> : <p>No account restrictions recorded.</p>}
    <h2>Support cases</h2>{cases.length ? <ul>{cases.map((item,index)=><li key={index}>{item.subject} · {item.status}</li>)}</ul> : <p>No support cases.</p>}
  </AuthCard>;
}
