import Link from "next/link";
import { notFound } from "next/navigation";
import { AuthCard } from "@/components/v2/auth-card";
import { authTransaction } from "@/lib/v2/runtime";
import { availableSlots, BookingError, expireRequests } from "@/lib/v2/booking";
import { dayInHarare } from "@/lib/v2/booking-view";
import { publicPractitioner } from "@/lib/v2/marketplace";

export const dynamic = "force-dynamic";
export default async function ChooseBooking({ params, searchParams }: { params: Promise<{ slug: string }>;
  searchParams: Promise<{ serviceId?: string; day?: string; error?: string }> }) {
  const { slug } = await params;
  const q = await searchParams;
  const data = await publicPractitioner(slug);
  if (!data || !data.profile.accepts_new_patients) notFound();
  const service = data.services.find(item => item.id === q.serviceId) ?? data.services[0];
  if (!service) notFound();
  const day = q.day || dayInHarare(1);
  let slots: { startsAt: string; endsAt: string }[] = [];
  try { slots = (await authTransaction(async c => { await expireRequests(c); return availableSlots(c,slug,service.id,day); })).slots; }
  catch (error) { if (!(error instanceof BookingError)) throw error; }
  return <AuthCard wide eyebrow="Book an appointment" title={`Choose a time with ${data.profile.public_name}`}
    description="Available times are shown in Harare time. Your appointment is reserved only after you review and submit it."
    error={q.error}>
    <ol className="v2-booking-progress" aria-label="Booking progress"><li aria-current="step">1. Service</li><li aria-current="step">2. Date and time</li><li>3. Review and book</li></ol>
    <p><Link href={`/v2/practitioners/${slug}`}>← Practitioner profile</Link></p>
    <h2>Consultation service</h2>
    <div className="v2-book-services">{data.services.map(item => <Link key={item.id} className={service.id === item.id ? "selected" : ""}
      href={`/v2/book/${slug}?serviceId=${item.id}&day=${encodeURIComponent(day)}`}>{item.name} · {item.duration_minutes} min · {item.currency} {(item.fee_minor/100).toFixed(2)}</Link>)}</div>
    <h2>Appointment date</h2>
    <form className="v2-form v2-inline-form" action={`/v2/book/${slug}`} method="get"><input type="hidden" name="serviceId" value={service.id} />
      <label>Choose a date<input name="day" type="date" defaultValue={day} min={dayInHarare(0)} max={dayInHarare(60)} required /></label><button type="submit">Show available times</button></form>
    <h2>Available times</h2>
    {slots.length ? ["Morning", "Afternoon"].map(period => {
      const periodSlots = slots.filter(slot => Number(new Intl.DateTimeFormat("en-US",{timeZone:"Africa/Harare",hour:"2-digit",hourCycle:"h23"}).format(new Date(slot.startsAt))) < 12 === (period === "Morning"));
      return periodSlots.length ? <section key={period} className="v2-time-group"><h3>{period}</h3><div className="v2-slot-grid">{periodSlots.map(slot => <Link key={slot.startsAt}
      href={`/v2/book/${slug}/review?serviceId=${service.id}&startsAt=${encodeURIComponent(slot.startsAt)}`}>
      {new Intl.DateTimeFormat("en-ZW",{ timeZone: "Africa/Harare", hour: "2-digit", minute: "2-digit" }).format(new Date(slot.startsAt))}</Link>)}</div></section> : null;
    })
      : <p className="v2-note">No available times for this date. Choose another day.</p>}
  </AuthCard>;
}
