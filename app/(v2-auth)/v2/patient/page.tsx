import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthCard } from "@/components/v2/auth-card";
import { appointmentsForUser, BookingError, expireRequests, notificationsForUser } from "@/lib/v2/booking";
import { authTransaction } from "@/lib/v2/runtime";

export const dynamic = "force-dynamic";
export default async function PatientWorkspace() {
  const token = (await cookies()).get("medbook_v2_session")?.value;
  if (!token) redirect("/signin");
  let data;
  try { data = await authTransaction(async c => {
    await expireRequests(c);
    const data = await appointmentsForUser(c,token);
    return { ...data, notifications: await notificationsForUser(c,data.user.id) };
  }); } catch (error) { if (error instanceof BookingError) redirect("/signin"); throw error; }
  const { user, appointments, notifications } = data;
  if (!user.patient) redirect("/v2/account");
  const upcoming = appointments.filter(a => a.status === "confirmed" && a.starts_at > new Date());
  const pending = appointments.filter(a => a.status === "pending");
  const previous = appointments.filter(a => !upcoming.includes(a) && !pending.includes(a));
  const render = (items: typeof appointments) => items.length ? <ul className="v2-appointment-list">{items.map(a =>
    <li key={a.id}><Link href={`/v2/patient/appointments/${a.reference}`}><strong>{a.service_name}</strong> with {a.public_name}</Link>
      <span>{new Intl.DateTimeFormat("en-ZW",{ dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Harare" }).format(a.starts_at)} · {a.status}</span></li>)}</ul>
    : <p>No appointments in this section.</p>;
  return <AuthCard wide eyebrow="Patient workspace" title={`Hello, ${user.name}`} description="Manage appointments with every MedBook practitioner from one account.">
    <div className="v2-summary-grid"><div><strong>{upcoming.length}</strong><span>Upcoming</span></div><div><strong>{pending.length}</strong><span>Pending</span></div><div><strong>{previous.length}</strong><span>Previous</span></div></div>
    <p><Link href="/v2/marketplace">Find another practitioner</Link> · <Link href="/v2/patient/settings">Account settings</Link></p>
    <h2>Upcoming appointments</h2>{render(upcoming)}
    <h2>Pending requests</h2>{render(pending)}
    <h2>Previous appointments</h2>{render(previous)}
    <h2>Notifications</h2>{notifications.length ? <ul className="v2-appointment-list">{notifications.map(n => <li key={n.id}>
      <Link href={`/v2/patient/appointments/${n.reference}`}>{n.kind.replaceAll("_"," ")} · {n.reference}</Link>
      <span>{new Intl.DateTimeFormat("en-ZW",{ dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Harare" }).format(n.created_at)}</span></li>)}</ul> : <p>No notifications yet.</p>}
  </AuthCard>;
}
