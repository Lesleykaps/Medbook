import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthCard } from "@/components/v2/auth-card";
import { appointmentsForUser, BookingError, expireRequests, notificationsForUser } from "@/lib/v2/booking";
import { authTransaction } from "@/lib/v2/runtime";
import { asPractitioner, ownProfile } from "@/lib/v2/practitioner";
import { subscriptionForPractitioner } from "@/lib/v2/subscription";

export const dynamic = "force-dynamic";
export default async function PractitionerWorkspace() {
  const token = (await cookies()).get("medbook_v2_session")?.value;
  if (!token) redirect("/signin");
  let data;
  try { data = await authTransaction(async c => {
    await expireRequests(c);
    const data = await appointmentsForUser(c,token);
    return { ...data, notifications: await notificationsForUser(c,data.user.id) };
  }); } catch (error) { if (error instanceof BookingError) redirect("/signin"); throw error; }
  const { user, appointments, notifications } = data;
  if (!user.practitioner) redirect("/v2/account");
  const pending = appointments.filter(a => a.status === "pending");
  const upcoming = appointments.filter(a => a.status === "confirmed" && a.starts_at > new Date());
  const today = appointments.filter(a => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Harare" }).format(a.starts_at) === new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Harare" }).format(new Date()));
  const [profile, billing] = await Promise.all([asPractitioner(token,c=>ownProfile(c)),authTransaction(c=>subscriptionForPractitioner(c,token))]);
  return <AuthCard wide eyebrow="MedBook Pro" title={`Welcome, ${user.name}`} description="Your independent practice, appointments and availability in one workspace.">
    <div className="v2-summary-grid"><div><strong>{today.length}</strong><span>Today&apos;s appointments</span></div><div><strong>{pending.length}</strong><span>Requests awaiting review</span></div>
      <div><strong>{upcoming.length}</strong><span>Upcoming visits</span></div></div>
    <div className="v2-pro-state"><div><span>Verification</span><strong>{profile?.verification_status.replaceAll("_"," ") || "Not started"}</strong><Link href="/v2/onboarding#verification">Manage verification</Link></div><div><span>Publication</span><strong>{profile?.publication_enabled ? "Enabled" : "Off"}</strong><Link href="/v2/onboarding">Manage profile</Link></div><div><span>Subscription</span><strong>{billing.subscription?.status.replaceAll("_"," ") || "Not started"}</strong><Link href="/v2/pro/subscription">View subscription</Link></div></div>
    <div className="v2-workspace-actions"><Link href="/v2/pro/calendar">Open calendar</Link><Link href="/v2/onboarding#availability">Update availability</Link><Link href="/v2/onboarding#services">Edit services</Link><Link href="/v2/preview">Preview public profile</Link></div>
    <h2>Pending requests</h2>{pending.length ? <ul className="v2-appointment-list">{pending.map(a => <li key={a.id}>
      <Link href={`/v2/pro/appointments/${a.reference}`}>{a.service_name} · {a.patient_name || a.guest_name}</Link><span>{a.reference}</span></li>)}</ul> : <p>No requests waiting.</p>}
    <h2>Upcoming appointments</h2>{upcoming.length ? <ul className="v2-appointment-list">{upcoming.map(a => <li key={a.id}>
      <Link href={`/v2/pro/appointments/${a.reference}`}>{a.service_name} · {a.patient_name || a.guest_name}</Link><span>{a.reference}</span></li>)}</ul> : <p>No upcoming visits.</p>}
    <h2>Notifications</h2>{notifications.length ? <ul className="v2-appointment-list">{notifications.map(n => <li key={n.id}>
      <Link href={`/v2/pro/appointments/${n.reference}`}>{n.kind.replaceAll("_"," ")} · {n.reference}</Link></li>)}</ul> : <p>No notifications yet.</p>}
  </AuthCard>;
}
