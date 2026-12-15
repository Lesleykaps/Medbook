import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthCard } from "@/components/v2/auth-card";
import { applicationHistory, asPractitioner, ownAvailability, ownExceptions, ownLocations, ownProfile, ownServices, professions, specialties } from "@/lib/v2/practitioner";

export const dynamic = "force-dynamic";
export default async function PractitionerOnboarding({ searchParams }: { searchParams: Promise<{ saved?: string; service?: string; availability?: string; scanned?: string; quarantined?: string; submitted?: string; published?: string; revised?: string; error?: string }> }) {
  const token = (await cookies()).get("medbook_v2_session")?.value;
  if (!token) redirect("/signin");
  const { profile, services, availability, exceptions, locations, categories, history, specialtyOptions } = await asPractitioner(token, async c => {
    const profile = await ownProfile(c);
    return { profile, services: await ownServices(c), availability: await ownAvailability(c), exceptions: await ownExceptions(c), locations: await ownLocations(c), categories: await professions(c),
      history: await applicationHistory(c), specialtyOptions: await specialties(c, profile?.profession_id ?? null) };
  });
  if (!profile) redirect("/v2/account");
  const query = await searchParams;
  const steps = [
    ["Professional profile", Boolean(profile.public_name && profile.title && (profile.biography?.trim().length ?? 0) >= 40)],
    ["Profession and policy", Boolean(profile.profession_id)],
    ["Active consultation service", services.some(service => service.active)],
    ["Weekly availability", availability.length > 0],
    ["Scanned credential", history.evidence.some(item => item.scan_status === "clean")],
  ] as const;
  const application = history.applications[0];
  const ready = steps.every(([,complete]) => complete);
  const needsRevision = application?.status === "changes_requested" || application?.status === "rejected";
  return <AuthCard wide eyebrow="MedBook Pro" title={application?.status === "approved" ? "Manage your public profile" : "Complete your practitioner profile"} description="Save each section as you go. Your profile appears in search only after verification, publication and entitlement checks." error={query.error} notice={query.saved ? "Your profile draft was saved." : query.service ? "Your service draft was saved." : query.availability ? "Your weekly hours were saved." : query.scanned ? "Your credential passed the security check." : query.quarantined ? "Your credential is awaiting a security scan." : query.submitted ? "Your application was submitted for verification." : query.published ? "Your publication choice was saved." : query.revised ? "Your revision is ready. Upload a credential for this application before resubmitting." : undefined}>
    {application?.status === "approved" && <p className="v2-note"><Link href="/v2/pro">Go to MedBook Pro overview</Link> · Your profile remains editable here.</p>}
    {needsRevision && <div className="v2-action-notice"><strong>{application.status === "rejected" ? "Application rejected" : "Corrections requested"}</strong><p>{application.decision_note || "Review your professional details and update the requested information before resubmitting."}</p><p>Start a revision, update the requested details and upload a credential for the new application.</p><form action="/api/v2/verification/revise" method="post"><button type="submit">Start revised application</button></form></div>}
    {application?.status === "draft" && application.version > 1 && <div className="v2-action-notice"><strong>Revision in progress</strong><p>Update the requested details and upload a credential for this version. A clean scan is required before resubmission.</p><a href="#verification">Go to credential upload</a></div>}
    {application?.status === "submitted" && <div className="v2-action-notice"><strong>Application under review</strong><p>Your submitted details are being reviewed. You can continue using your workspace while you wait.</p></div>}
    <h2>Onboarding progress</h2>
    <p>{steps.filter(([,complete]) => complete).length} of {steps.length} preparation steps complete. {needsRevision ? "Reviewer corrections are still required." : application?.status === "submitted" ? "Your application is awaiting review." : "Your changes are saved as you go."}</p>
    <progress value={steps.filter(([,complete]) => complete).length} max={steps.length} aria-label="Onboarding progress" />
    <ol className="v2-steps">{steps.map(([label,complete]) => <li key={label} className={complete ? "complete" : ""}>{complete ? "Complete" : "To do"}: {label}</li>)}</ol>
    <p>Verification status: <strong>{application?.status.replaceAll("_"," ") ?? "Not started"}</strong>{needsRevision && " · action needed"}</p>
    {application?.decision_note && <p className="v2-note">Reviewer note: {application.decision_note}</p>}
    <p><Link href="/v2/preview">Preview your private public profile</Link></p>
    <form className="v2-form" action="/api/v2/practitioner/profile" method="post">
      <label>Public name<input name="publicName" defaultValue={profile.public_name ?? ""} required minLength={2} maxLength={160} /></label>
      <label>Professional title<input name="title" defaultValue={profile.title ?? ""} required minLength={2} maxLength={160} /></label>
      <label>About your practice<textarea name="biography" defaultValue={profile.biography ?? ""} minLength={40} maxLength={3000} rows={7} /></label>
      <label>Qualifications you want to show publicly<textarea name="qualifications" defaultValue={profile.qualifications} maxLength={1000} rows={3} /></label>
      <label>Consultation languages (comma separated)<input name="languages" defaultValue={profile.languages} maxLength={300} /></label>
      <p>Qualifications and languages are practitioner supplied. Only list information you can support with your professional credentials.</p>
      <button type="submit">Save draft</button>
    </form>
    <h2 id="locations">Consulting locations</h2><p>These addresses are descriptive and appear publicly while active. Confirm the visit location directly with the patient; weekly availability is shared across your practice.</p>
    {locations.length ? <ul>{locations.map(item=><li key={item.id}><strong>{item.label}</strong> · {item.city} · {item.active ? "Visible" : "Hidden"}
      <form className="v2-form" action="/api/v2/practitioner/manage" method="post"><input type="hidden" name="action" value="location-save" /><input type="hidden" name="id" value={item.id} />
        <label>Location name<input name="label" defaultValue={item.label} minLength={2} maxLength={120} required /></label>
        <label>City<input name="city" defaultValue={item.city} minLength={2} maxLength={120} required /></label>
        <label>Public address<input name="address" defaultValue={item.address} minLength={4} maxLength={300} required /></label><button type="submit">Save location</button></form>
      <form action="/api/v2/practitioner/manage" method="post"><input type="hidden" name="action" value="location-active" /><input type="hidden" name="id" value={item.id} /><input type="hidden" name="active" value={item.active ? "false" : "true"} /><button type="submit">{item.active ? "Hide location" : "Show location"}</button></form>
    </li>)}</ul> : <p>No consulting location added. Patients will be asked to confirm the venue with you.</p>}
    {locations.length < 5 && <form className="v2-form" action="/api/v2/practitioner/manage" method="post"><input type="hidden" name="action" value="location-save" />
      <label>Location name<input name="label" minLength={2} maxLength={120} required /></label><label>City<input name="city" minLength={2} maxLength={120} required /></label>
      <label>Public address<input name="address" minLength={4} maxLength={300} required /></label><button type="submit">Add consulting location</button></form>}
    {specialtyOptions.available.length > 0 && <section><h2>Specialties</h2><p>Select the areas that describe your practice.</p>
      <ul>{specialtyOptions.available.map(item => { const selected = specialtyOptions.selected.includes(item.id); return <li key={item.id}>{item.name}
        <form action="/api/v2/practitioner/manage" method="post"><input type="hidden" name="action" value="specialty" /><input type="hidden" name="id" value={item.id} /><input type="hidden" name="selected" value={selected ? "false" : "true"} /><button type="submit">{selected ? "Remove" : "Add"}</button></form>
      </li>; })}</ul>
    </section>}
    <h2>Profession and booking policy</h2>
    <form className="v2-form" action="/api/v2/practitioner/manage" method="post">
      <input type="hidden" name="action" value="settings" />
      <label>Profession<select name="professionId" defaultValue={profile.profession_id ?? ""} required><option value="">Choose a profession</option>{categories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
      <label>Minimum notice before booking (hours)<input name="bookingNoticeHours" type="number" min={0} max={720} defaultValue={profile.booking_notice_hours} required /></label>
      <label>Cancellation notice (hours)<input name="cancellationNoticeHours" type="number" min={0} max={720} defaultValue={profile.cancellation_notice_hours} required /></label>
      <label>Appointment confirmation<select name="confirmationMode" defaultValue={profile.confirmation_mode}><option value="review">Review each request</option><option value="instant">Confirm available times instantly</option></select></label>
      <label>Request review window (hours)<input name="reviewWindowHours" type="number" min={1} max={168} defaultValue={profile.review_window_hours} required /></label>
      <label className="v2-check"><input name="acceptsNewPatients" type="checkbox" defaultChecked={profile.accepts_new_patients} />Accepting new patients</label>
      <button type="submit">Save profession and policy</button>
    </form>
    <h2 id="services">Services and pricing</h2>
    {services.length ? <ul>{services.map(service => <li key={service.id}><strong>{service.name}</strong> · {service.active ? "Active" : "Draft"}
      <form action="/api/v2/practitioner/manage" method="post" className="v2-form"><input type="hidden" name="action" value="service-edit" /><input type="hidden" name="id" value={service.id} />
        <label>Service name<input name="name" defaultValue={service.name} required minLength={2} maxLength={120} /></label>
        <label>Description<textarea name="description" defaultValue={service.description ?? ""} maxLength={1000} rows={3} /></label>
        <label>Duration in minutes<input name="durationMinutes" type="number" min={5} max={480} defaultValue={service.duration_minutes} required /></label>
        <label>Fee amount<input name="feeMajor" type="number" min={0} step="0.01" defaultValue={(service.fee_minor / 100).toFixed(2)} required /></label>
        <label>Currency<select name="currency" defaultValue={service.currency}><option value="USD">USD</option><option value="ZWL">ZWL</option></select></label>
        <button type="submit">Save service</button></form>
      <form action="/api/v2/practitioner/manage" method="post"><input type="hidden" name="action" value="service-active" /><input type="hidden" name="id" value={service.id} /><input type="hidden" name="active" value={service.active ? "false" : "true"} /><button type="submit">{service.active ? "Pause service" : "Activate service"}</button></form>
    </li>)}</ul> : <p>No services added yet.</p>}
    <form className="v2-form" action="/api/v2/practitioner/service" method="post">
      <label>Service name<input name="name" required minLength={2} maxLength={120} /></label>
      <label>Description<textarea name="description" maxLength={1000} rows={4} /></label>
      <label>Duration in minutes<input name="durationMinutes" type="number" min={5} max={480} required /></label>
      <label>Fee amount<input name="feeMajor" type="number" min={0} step="0.01" required /></label>
      <label>Currency<select name="currency"><option value="USD">USD</option><option value="ZWL">ZWL</option></select></label>
      <button type="submit">Add service draft</button>
    </form>
    <h2 id="availability">Weekly availability</h2>
    {availability.length ? <ul>{availability.map(rule => <li key={rule.id}>{["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"][rule.weekday]} · {rule.starts_local.slice(0,5)}–{rule.ends_local.slice(0,5)} (Harare time)
      <form action="/api/v2/practitioner/manage" method="post" className="v2-form"><input type="hidden" name="action" value="availability-edit" /><input type="hidden" name="id" value={rule.id} /><input type="hidden" name="weekday" value={rule.weekday} />
        <label>Start<input type="time" name="startsLocal" defaultValue={rule.starts_local.slice(0,5)} required /></label>
        <label>End<input type="time" name="endsLocal" defaultValue={rule.ends_local.slice(0,5)} required /></label><button type="submit">Save hours</button></form>
    </li>)}</ul> : <p>No weekly hours added yet.</p>}
    <form className="v2-form" action="/api/v2/practitioner/availability" method="post">
      <label>Day<select name="weekday">{["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"].map((day, index) => <option key={day} value={index + 1}>{day}</option>)}</select></label>
      <label>Start time<input type="time" name="startsLocal" required /></label>
      <label>End time<input type="time" name="endsLocal" required /></label>
      <button type="submit">Add weekly hours</button>
    </form>
    <h2>Time away</h2><p>Block future hours when you are unavailable. Times are interpreted in Africa/Harare.</p>
    {exceptions.length > 0 && <ul>{exceptions.map(item => <li key={item.id}>{item.starts_local} to {item.ends_local}
      <form action="/api/v2/practitioner/manage" method="post"><input type="hidden" name="action" value="exception-remove" /><input type="hidden" name="id" value={item.id} /><button type="submit">Remove block</button></form></li>)}</ul>}
    <form className="v2-form" action="/api/v2/practitioner/manage" method="post"><input type="hidden" name="action" value="exception-add" />
      <label>From<input type="datetime-local" name="startsLocal" required /></label>
      <label>Until<input type="datetime-local" name="endsLocal" required /></label><button type="submit">Block time</button>
    </form>
    <h2 id="verification">Professional credentials and verification</h2>
    <p>Upload a PDF, PNG or JPEG up to 5 MB. Documents are encrypted and kept private for verification.</p>
    {history.evidence.length > 0 && <ul>{history.evidence.map((item,index) => <li key={index}>{item.filename} · {item.scan_status}</li>)}</ul>}
    <form className="v2-form" action="/api/v2/verification/upload" method="post" encType="multipart/form-data">
      <label>Credential document<input name="evidence" type="file" accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg" required /></label>
      <button type="submit">Upload credential</button>
    </form>
    <h2>Application history</h2>
    {history.applications.length ? <ol>{history.applications.map(item => <li key={item.id}>Version {item.version}: {item.status.replaceAll("_"," ")}{item.decision_note ? ` — ${item.decision_note}` : ""}</li>)}</ol> : <p>No application submitted yet.</p>}
    {(!application || application.status === "draft") && <form className="v2-form" action="/api/v2/verification/submit" method="post"><button type="submit" disabled={!ready}>Submit for verification</button></form>}
    {application?.status === "approved" && <section><h2>Publication</h2><p>{profile.publication_enabled ? "Your profile is published while your entitlement remains active." : "Your profile is approved. Publish to start your one-time 14-day MedBook Pro trial."}</p>
      {profile.publication_enabled && <p><Link href={`/v2/practitioners/${profile.slug}`}>View public profile</Link></p>}
      <form className="v2-form" action="/api/v2/verification/publish" method="post"><input type="hidden" name="enabled" value={profile.publication_enabled ? "false" : "true"} /><button type="submit">{profile.publication_enabled ? "Unpublish profile" : "Publish and start trial"}</button></form>
    </section>}
  </AuthCard>;
}
