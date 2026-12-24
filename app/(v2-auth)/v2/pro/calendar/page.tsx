import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthCard } from "@/components/v2/auth-card";
import { appointmentsForUser, BookingError } from "@/lib/v2/booking";
import { authTransaction } from "@/lib/v2/runtime";
export const dynamic = "force-dynamic";
export default async function PractitionerCalendar({ searchParams }: { searchParams: Promise<{ day?: string; view?: string }> }) {
  const token = (await cookies()).get("medbook_v2_session")?.value;
  if (!token) redirect("/signin");
  let data;
  try { data = await authTransaction(c => appointmentsForUser(c,token)); }
  catch (error) { if (error instanceof BookingError) redirect("/signin"); throw error; }
  const { user, appointments } = data;
  if (!user.practitioner) redirect("/v2/account");
  const query = await searchParams;
  const today = new Intl.DateTimeFormat("en-CA",{ timeZone: "Africa/Harare", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const requestedDay = query.day || "";
  const parsedDay = /^\d{4}-\d{2}-\d{2}$/.test(requestedDay) ? new Date(`${requestedDay}T00:00:00Z`) : null;
  const day = parsedDay && !Number.isNaN(parsedDay.getTime()) && parsedDay.toISOString().slice(0,10) === requestedDay ? requestedDay : today;
  const view = query.view === "day" ? "day" : "week";
  const base = new Date(`${day}T00:00:00Z`);
  const monday = new Date(base);
  monday.setUTCDate(base.getUTCDate() - ((base.getUTCDay() + 6) % 7));
  const days = Array.from({length: view === "week" ? 7 : 1}, (_, index) => { const value = new Date(view === "week" ? monday : base); value.setUTCDate(value.getUTCDate() + index); return value.toISOString().slice(0,10); });
  const dateOf = (date: Date) => new Intl.DateTimeFormat("en-CA",{ timeZone: "Africa/Harare", year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
  const items = appointments.filter(a => days.includes(dateOf(a.starts_at)));
  const shifted = (amount: number) => { const date = new Date(view === "week" ? monday : base); date.setUTCDate(date.getUTCDate() + amount); return date.toISOString().slice(0,10); };
  return <AuthCard wide eyebrow="MedBook Pro" title="Calendar" description="Your appointment diary in Harare time.">
    <p><Link href="/v2/pro">← Overview</Link></p>
    <div className="v2-calendar-toolbar"><nav aria-label="Calendar view"><Link aria-current={view === "week" ? "page" : undefined} href={`/v2/pro/calendar?day=${day}&view=week`}>Week</Link><Link aria-current={view === "day" ? "page" : undefined} href={`/v2/pro/calendar?day=${day}&view=day`}>Day</Link></nav><form className="v2-form v2-inline-form" action="/v2/pro/calendar" method="get"><input type="hidden" name="view" value={view} /><label>Go to date<input type="date" name="day" defaultValue={day} /></label><button type="submit">Go</button></form><nav aria-label="Calendar period"><Link href={`/v2/pro/calendar?day=${shifted(view === "week" ? -7 : -1)}&view=${view}`}>← Previous</Link><Link href={`/v2/pro/calendar?day=${today}&view=${view}`}>Today</Link><Link href={`/v2/pro/calendar?day=${shifted(view === "week" ? 7 : 1)}&view=${view}`}>Next →</Link></nav></div>
    <p className="v2-calendar-summary">{items.length} {items.length === 1 ? "appointment" : "appointments"} in this {view}</p>
    <div className={`v2-calendar-grid v2-calendar-grid--${view}`}>{days.map(date => { const dayItems = items.filter(item => dateOf(item.starts_at) === date).sort((a,b) => a.starts_at.getTime() - b.starts_at.getTime()); return <section key={date} className={date === today ? "v2-calendar-today" : ""}><h2>{new Intl.DateTimeFormat("en-ZW",{weekday:"short",month:"short",day:"numeric",timeZone:"UTC"}).format(new Date(`${date}T00:00:00Z`))}</h2>{dayItems.length ? <ul>{dayItems.map(a => <li key={a.id}><Link href={`/v2/pro/appointments/${a.reference}`}><strong>{new Intl.DateTimeFormat("en-ZW",{timeStyle:"short",timeZone:"Africa/Harare"}).format(a.starts_at)}</strong><span>{a.service_name}</span><small>{a.patient_name || a.guest_name}</small><em>{a.status}</em></Link></li>)}</ul> : <p>No appointments</p>}</section>; })}</div>
    <p><Link href="/v2/onboarding#availability">Manage working hours and time away</Link></p>
  </AuthCard>;
}
