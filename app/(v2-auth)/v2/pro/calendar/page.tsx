import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthCard } from "@/components/v2/auth-card";
import { appointmentsForUser, BookingError } from "@/lib/v2/booking";
import { authTransaction } from "@/lib/v2/runtime";
export const dynamic = "force-dynamic";
export default async function PractitionerCalendar({ searchParams }: { searchParams: Promise<{ day?: string }> }) {
  const token = (await cookies()).get("medbook_v2_session")?.value;
  if (!token) redirect("/signin");
  let data;
  try { data = await authTransaction(c => appointmentsForUser(c,token)); }
  catch (error) { if (error instanceof BookingError) redirect("/signin"); throw error; }
  const { user, appointments } = data;
  if (!user.practitioner) redirect("/v2/account");
  const day = (await searchParams).day || new Intl.DateTimeFormat("en-CA",{ timeZone: "Africa/Harare", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const items = appointments.filter(a => new Intl.DateTimeFormat("en-CA",{ timeZone: "Africa/Harare", year: "numeric", month: "2-digit", day: "2-digit" }).format(a.starts_at) === day);
  return <AuthCard wide eyebrow="MedBook Pro" title="Calendar" description="Your appointment diary in Harare time.">
    <p><Link href="/v2/pro">← Overview</Link></p>
    <form className="v2-form v2-inline-form" action="/v2/pro/calendar" method="get"><label>Day<input type="date" name="day" defaultValue={day} /></label><button type="submit">Show day</button></form>
    {items.length ? <ul className="v2-appointment-list">{items.sort((a,b)=>a.starts_at.getTime()-b.starts_at.getTime()).map(a => <li key={a.id}>
      <Link href={`/v2/pro/appointments/${a.reference}`}>{a.service_name} · {a.patient_name || a.guest_name}</Link>
      <span>{new Intl.DateTimeFormat("en-ZW",{ timeStyle: "short", timeZone: "Africa/Harare" }).format(a.starts_at)} · {a.status}</span></li>)}</ul>
      : <p>No appointments on this day.</p>}
    <p><Link href="/v2/onboarding">Manage working hours and time away</Link></p>
  </AuthCard>;
}
