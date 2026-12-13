import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthCard } from "@/components/v2/auth-card";
import { appointmentsForUser } from "@/lib/v2/booking";
import { authTransaction } from "@/lib/v2/runtime";
export const dynamic = "force-dynamic";
export default async function PractitionerAppointments() {
  const token = (await cookies()).get("medbook_v2_session")?.value;
  if (!token) redirect("/signin");
  const { user, appointments } = await authTransaction(c => appointmentsForUser(c,token));
  if (!user.practitioner) redirect("/v2/account");
  return <AuthCard wide eyebrow="MedBook Pro" title="Appointments" description="Review requests and manage the visits on your own calendar.">
    <p><Link href="/v2/pro">← Overview</Link></p>
    {appointments.length ? <ul className="v2-appointment-list">{appointments.map(a => <li key={a.id}>
      <Link href={`/v2/pro/appointments/${a.reference}`}><strong>{a.patient_name || a.guest_name}</strong> · {a.service_name}</Link>
      <span>{new Intl.DateTimeFormat("en-ZW",{ dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Harare" }).format(a.starts_at)} · {a.status}</span></li>)}</ul>
      : <p>No appointments yet.</p>}
  </AuthCard>;
}
