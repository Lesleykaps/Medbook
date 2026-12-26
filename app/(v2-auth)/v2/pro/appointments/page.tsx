import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthCard } from "@/components/v2/auth-card";
import { appointmentsForUser, BookingError } from "@/lib/v2/booking";
import { authTransaction } from "@/lib/v2/runtime";
export const dynamic = "force-dynamic";
export default async function PractitionerAppointments({searchParams}:{searchParams:Promise<{status?:string}>}) {
  const token = (await cookies()).get("medbook_v2_session")?.value;
  if (!token) redirect("/signin");
  let data;
  try { data = await authTransaction(c => appointmentsForUser(c,token)); }
  catch (error) { if (error instanceof BookingError) redirect("/signin"); throw error; }
  const { user, appointments } = data;
  if (!user.practitioner) redirect("/v2/account");
  const requested = (await searchParams).status || "all";
  const status = ["all","pending","confirmed","completed","cancelled","declined","expired","no_show"].includes(requested) ? requested : "all";
  const visible = status === "all" ? appointments : appointments.filter(item => item.status === status);
  return <AuthCard wide eyebrow="MedBook Pro" title="Appointments" description="Review requests and manage the visits on your own calendar.">
    <p><Link href="/v2/pro">← Overview</Link></p>
    <nav className="v2-filter-tabs" aria-label="Appointment status">{["all","pending","confirmed","completed","cancelled"].map(item => <Link key={item} href={item === "all" ? "/v2/pro/appointments" : `/v2/pro/appointments?status=${item}`} aria-current={status === item ? "page" : undefined}>{item === "pending" ? `Pending (${appointments.filter(a=>a.status === "pending").length})` : item.replaceAll("_"," ")}</Link>)}</nav>
    <p>{visible.length} {visible.length === 1 ? "appointment" : "appointments"} shown</p>
    {visible.length ? <ul className="v2-appointment-list">{visible.map(a => <li key={a.id}>
      <Link href={`/v2/pro/appointments/${a.reference}`}><strong>{a.patient_name || a.guest_name}</strong> · {a.service_name}</Link>
      <span>{new Intl.DateTimeFormat("en-ZW",{ dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Harare" }).format(a.starts_at)} · {a.status}</span></li>)}</ul>
      : <p>{status === "all" ? "No appointments yet." : `No ${status.replaceAll("_"," ")} appointments.`}</p>}
  </AuthCard>;
}
