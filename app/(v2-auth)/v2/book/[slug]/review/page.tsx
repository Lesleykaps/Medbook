import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AuthCard } from "@/components/v2/auth-card";
import { sessionUser } from "@/lib/v2/auth";
import { availableSlots } from "@/lib/v2/booking";
import { publicPractitioner } from "@/lib/v2/marketplace";
import { authTransaction } from "@/lib/v2/runtime";

export const dynamic = "force-dynamic";
export default async function BookingReview({ params, searchParams }: { params: Promise<{ slug: string }>;
  searchParams: Promise<{ serviceId?: string; startsAt?: string }> }) {
  const { slug } = await params;
  const { serviceId, startsAt } = await searchParams;
  const data = await publicPractitioner(slug);
  if (!data || !data.profile.accepts_new_patients || !serviceId || !startsAt) notFound();
  const service = data.services.find(item => item.id === serviceId);
  if (!service || Number.isNaN(Date.parse(startsAt))) notFound();
  const day = new Intl.DateTimeFormat("en-CA",{ timeZone: "Africa/Harare", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(startsAt));
  const slots = await authTransaction(c => availableSlots(c,slug,serviceId,day));
  if (!slots.slots.some(slot => slot.startsAt === new Date(startsAt).toISOString())) notFound();
  const token = (await cookies()).get("medbook_v2_session")?.value;
  const user = token ? await authTransaction(c => sessionUser(c,token)) : null;
  const reviewPath = `/v2/book/${slug}/review?serviceId=${serviceId}&startsAt=${encodeURIComponent(startsAt)}`;
  const dateText = new Intl.DateTimeFormat("en-ZW",{ dateStyle: "full", timeStyle: "short", timeZone: "Africa/Harare" }).format(new Date(startsAt));
  return <AuthCard wide eyebrow="Review appointment" title="Check your booking" description="Review the practitioner, time and fee before you send this request.">
    <ol className="v2-booking-progress" aria-label="Booking progress"><li>1. Service</li><li>2. Date and time</li><li aria-current="step">3. Review and book</li></ol>
    <div className="v2-review-summary"><p><strong>Practitioner:</strong> {data.profile.public_name}</p><p><strong>Service:</strong> {service.name}</p>
      <p><strong>Date and time:</strong> {dateText} (Harare)</p><p><strong>Duration:</strong> {service.duration_minutes} minutes</p>
      <p><strong>Consultation fee:</strong> {service.currency} {(service.fee_minor/100).toFixed(2)}</p>
      <p><strong>Consulting location:</strong> {data.locations.length ? `${data.locations.map(item=>`${item.label}, ${item.city}`).join("; ")}. Confirm the venue directly with the practitioner before visiting.` : "Confirm the venue directly with the practitioner before visiting."}</p>
      <p><strong>Confirmation:</strong> {slots.offering.confirmation_mode === "review" ? "The practitioner must approve your request." : "Instant confirmation if the time remains available."}</p>
      <p><strong>Booking policy:</strong> Book at least {data.profile.booking_notice_hours} hours ahead. Cancellation notice: {data.profile.cancellation_notice_hours} hours.</p></div>
    <p><Link href={`/v2/book/${slug}?serviceId=${serviceId}&day=${day}`}>Change time</Link></p>
    {!user?.patient && <div className="v2-book-choice"><span className="v2-eyebrow">Choose how to continue</span><p>Book below as a guest, or use a patient account to keep all appointments together.</p><Link href={`/signin?next=${encodeURIComponent(reviewPath)}`}>Sign in</Link>
      <Link href={`/register?next=${encodeURIComponent(reviewPath)}`}>Create a patient account</Link></div>}
    <form className="v2-form" action="/api/v2/booking/create" method="post">
      <input type="hidden" name="slug" value={slug} /><input type="hidden" name="serviceId" value={serviceId} />
      <input type="hidden" name="startsAt" value={startsAt} /><input type="hidden" name="idempotencyKey" value={randomUUID()} />
      {user?.patient ? <p>Booking as <strong>{user.name}</strong> ({user.email}). This appointment will appear in your patient workspace.</p>
        : <><input type="hidden" name="bookAsGuest" value="1" /><h2>Continue as a guest</h2>
          <label>Full name<input name="guestName" autoComplete="name" minLength={2} required /></label>
          <label>Email address<input name="guestEmail" type="email" autoComplete="email" required /></label>
          <label>Phone (optional)<input name="guestPhone" type="tel" autoComplete="tel" /></label>
          <p>A private management link will be sent to your email. The booking reference alone does not grant access.</p></>}
      <button type="submit">{slots.offering.confirmation_mode === "review" ? "Send appointment request" : "Confirm appointment"}</button>
    </form>
  </AuthCard>;
}
