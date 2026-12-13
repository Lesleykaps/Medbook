import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AuthCard } from "@/components/v2/auth-card";
import { asPractitioner, ownAvailability, ownProfile, ownServices, professions } from "@/lib/v2/practitioner";

export const dynamic = "force-dynamic";
export default async function PrivateProfilePreview() {
  const token = (await cookies()).get("medbook_v2_session")?.value;
  if (!token) redirect("/signin");
  const data = await asPractitioner(token, async c => ({ profile: await ownProfile(c), services: await ownServices(c),
    availability: await ownAvailability(c), categories: await professions(c) }));
  if (!data.profile) redirect("/v2/account");
  const profession = data.categories.find(item => item.id === data.profile?.profession_id)?.name ?? "Profession pending";
  return <AuthCard eyebrow="Private preview" title={data.profile.public_name || "Your public name"}
    description="Only you can see this preview. Approval and an active MedBook Pro entitlement are required before publication.">
    <p><strong>{data.profile.title || "Professional title"}</strong> · {profession}</p>
    <p>{data.profile.biography || "Add a biography to your profile."}</p>
    <h2>Services and fees</h2>
    {data.services.length ? <ul>{data.services.map(service => <li key={service.id}>{service.name} · {service.duration_minutes} minutes · {service.currency} {(service.fee_minor / 100).toFixed(2)}</li>)}</ul> : <p>No services yet.</p>}
    <h2>Availability</h2>
    <p>{data.availability.length} weekly day{data.availability.length === 1 ? "" : "s"} configured.</p>
    <p><Link href="/v2/onboarding">Return to onboarding</Link></p>
  </AuthCard>;
}
