import Link from "next/link";
import { notFound } from "next/navigation";
import { publicPractitioner } from "@/lib/v2/marketplace";

export const dynamic = "force-dynamic";
export default async function PractitionerProfile({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const data = await publicPractitioner(slug);
  if (!data) notFound();
  const { profile, services, hours, specialties } = data;
  return <article className="v2-market v2-profile">
    <p><Link href="/v2/marketplace">← All practitioners</Link></p>
    <span className="v2-eyebrow">Verified {profile.profession_name}</span><h1>{profile.public_name}</h1>
    <p className="v2-lede">{profile.title}</p><p>{profile.biography}</p>
    {specialties.length > 0 && <p><strong>Specialties:</strong> {specialties.map(item => item.name).join(", ")}</p>}
    <h2>Consultations and fees</h2>
    <ul>{services.map(service => <li key={service.id}><strong>{service.name}</strong> · {service.duration_minutes} minutes · {service.currency} {(service.fee_minor / 100).toFixed(2)}{service.description && <p>{service.description}</p>}
      {profile.accepts_new_patients && <Link href={`/v2/book/${encodeURIComponent(slug)}?serviceId=${service.id}`}>Choose a time</Link>}</li>)}</ul>
    <h2>Weekly hours</h2><ul>{hours.map(rule => <li key={rule.weekday}>{["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"][rule.weekday]} · {rule.starts_local.slice(0,5)}–{rule.ends_local.slice(0,5)} (Harare time)</li>)}</ul>
    <h2>Booking policy</h2><p>Book at least {profile.booking_notice_hours} hours ahead. Cancellation notice: {profile.cancellation_notice_hours} hours.</p>
    <p>{profile.accepts_new_patients ? "Accepting new patients" : "Currently not accepting new patients"}</p>
  </article>;
}
