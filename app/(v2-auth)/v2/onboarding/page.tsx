import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AuthCard } from "@/components/v2/auth-card";
import { asPractitioner, ownAvailability, ownProfile, ownServices } from "@/lib/v2/practitioner";

export const dynamic = "force-dynamic";
export default async function PractitionerOnboarding({ searchParams }: { searchParams: Promise<{ saved?: string; service?: string; availability?: string; error?: string }> }) {
  const token = (await cookies()).get("medbook_v2_session")?.value;
  if (!token) redirect("/signin");
  const { profile, services, availability } = await asPractitioner(token, async c => ({ profile: await ownProfile(c), services: await ownServices(c), availability: await ownAvailability(c) }));
  if (!profile) redirect("/v2/account");
  const query = await searchParams;
  return <AuthCard eyebrow="MedBook Pro" title="Your practitioner profile" description="Prepare your private profile. It will not appear in search until professional verification and publication checks are complete." error={query.error} notice={query.saved ? "Your profile draft was saved." : query.service ? "Your service draft was saved." : query.availability ? "Your weekly hours were saved." : undefined}>
    <form className="v2-form" action="/api/v2/practitioner/profile" method="post">
      <label>Public name<input name="publicName" defaultValue={profile.public_name ?? ""} required minLength={2} maxLength={160} /></label>
      <label>Professional title<input name="title" defaultValue={profile.title ?? ""} required minLength={2} maxLength={160} /></label>
      <label>About your practice<textarea name="biography" defaultValue={profile.biography ?? ""} maxLength={3000} rows={7} /></label>
      <button type="submit">Save draft</button>
    </form>
    <h2>Services</h2>
    {services.length ? <ul>{services.map((service, index) => <li key={index}>{service.name} · {service.duration_minutes} minutes · {service.currency} {(service.fee_minor / 100).toFixed(2)}</li>)}</ul> : <p>No services added yet.</p>}
    <form className="v2-form" action="/api/v2/practitioner/service" method="post">
      <label>Service name<input name="name" required minLength={2} maxLength={120} /></label>
      <label>Description<textarea name="description" maxLength={1000} rows={4} /></label>
      <label>Duration in minutes<input name="durationMinutes" type="number" min={5} max={480} required /></label>
      <label>Fee amount<input name="feeMajor" type="number" min={0} step="0.01" required /></label>
      <label>Currency<select name="currency"><option value="USD">USD</option><option value="ZWL">ZWL</option></select></label>
      <button type="submit">Add service draft</button>
    </form>
    <h2>Weekly availability</h2>
    {availability.length ? <ul>{availability.map(rule => <li key={rule.weekday}>{["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"][rule.weekday]} · {rule.starts_local.slice(0,5)}–{rule.ends_local.slice(0,5)} (Harare time)</li>)}</ul> : <p>No weekly hours added yet.</p>}
    <form className="v2-form" action="/api/v2/practitioner/availability" method="post">
      <label>Day<select name="weekday">{["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"].map((day, index) => <option key={day} value={index + 1}>{day}</option>)}</select></label>
      <label>Start time<input type="time" name="startsLocal" required /></label>
      <label>End time<input type="time" name="endsLocal" required /></label>
      <button type="submit">Add weekly hours</button>
    </form>
  </AuthCard>;
}
