import Link from "next/link";

export type ProfilePresentation = {
  slug: string; public_name: string; title: string; biography: string; profession_name: string;
  booking_notice_hours: number; cancellation_notice_hours: number; accepts_new_patients: boolean;
};
export type ProfileService = { id: string; name: string; description: string | null; duration_minutes: number; fee_minor: number; currency: string };
export type ProfileHours = { weekday: number; starts_local: string; ends_local: string };

export function PractitionerProfileView({ profile, services, hours, specialties, privatePreview = false }: {
  profile: ProfilePresentation; services: ProfileService[]; hours: ProfileHours[]; specialties: string[]; privatePreview?: boolean;
}) {
  const initials = profile.public_name.split(/\s+/).map(part => part[0]).slice(0, 2).join("").toUpperCase();
  const canBook = !privatePreview && profile.accepts_new_patients && services.length > 0;
  return <article className="v2-market v2-profile-view">
    <p className="v2-back"><Link href={privatePreview ? "/v2/onboarding" : "/v2/marketplace"}>← {privatePreview ? "Return to profile editor" : "All practitioners"}</Link></p>
    {privatePreview && <div className="v2-preview-banner"><strong>Private preview</strong><span>This is how your profile will appear after approval, publication and an active MedBook Pro entitlement. Booking is unavailable in preview.</span></div>}
    <header className="v2-profile-header"><span className="v2-avatar v2-avatar-large" aria-hidden="true">{initials}</span><div><span className="v2-badge">{privatePreview ? "Preview · verification required" : "Verified practitioner"}</span><h1>{profile.public_name}</h1><p className="v2-lede">{profile.title}</p><p>{profile.profession_name}</p></div></header>
    <div className="v2-profile-columns"><div className="v2-profile-main">
      <section><h2>About</h2><p>{profile.biography || "Add a professional biography to complete your profile."}</p></section>
      {specialties.length > 0 && <section><h2>Specialties</h2><ul className="v2-chip-list">{specialties.map(name => <li key={name}>{name}</li>)}</ul></section>}
      <section id="services"><h2>Services and consultation fees</h2>{services.length ? <ul className="v2-service-list">{services.map(service => <li key={service.id}><div><h3>{service.name}</h3>{service.description && <p>{service.description}</p>}<p>{service.duration_minutes} minutes</p></div><div><strong>{service.currency} {(service.fee_minor / 100).toFixed(2)}</strong>{canBook && <Link href={`/v2/book/${encodeURIComponent(profile.slug)}?serviceId=${service.id}`}>Choose a time</Link>}</div></li>)}</ul> : <p>Services will appear after they are added.</p>}</section>
      <section><h2>Weekly availability</h2>{hours.length ? <ul className="v2-hours-list">{hours.map((rule, index) => <li key={`${rule.weekday}-${index}`}><span>{["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"][rule.weekday]}</span><strong>{rule.starts_local.slice(0, 5)}–{rule.ends_local.slice(0, 5)}</strong></li>)}</ul> : <p>Weekly hours have not been added.</p>}<p className="v2-fine-print">All times are shown in Harare time. Available booking slots are confirmed in the booking flow.</p></section>
      <section><h2>Booking policy</h2><p>Book at least {profile.booking_notice_hours} hours ahead. Cancellation notice: {profile.cancellation_notice_hours} hours.</p></section>
    </div><aside className="v2-booking-panel"><span className="v2-eyebrow">Consultations</span><h2>{privatePreview ? "Profile preview" : "Book an appointment"}</h2><p>{profile.accepts_new_patients ? "Accepting new patients" : "Currently not accepting new patients"}</p><p>Choose a service, then see actual available times before you submit your request.</p>{canBook ? <Link className="v2-button" href={`/v2/book/${encodeURIComponent(profile.slug)}`}>See available times</Link> : <span className="v2-disabled-action">{privatePreview ? "Booking disabled in preview" : "Booking currently unavailable"}</span>}<Link href="/v2/guest/recover">Find an existing booking</Link></aside></div>
  </article>;
}
