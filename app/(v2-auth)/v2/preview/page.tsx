import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { PractitionerProfileView } from "@/components/v2/practitioner-profile";
import { asPractitioner, ownAvailability, ownLocations, ownProfile, ownServices, professions, specialties } from "@/lib/v2/practitioner";

export const dynamic = "force-dynamic";
export default async function PrivateProfilePreview() {
  const token = (await cookies()).get("medbook_v2_session")?.value;
  if (!token) redirect("/signin");
  const data = await asPractitioner(token, async c => { const profile = await ownProfile(c); return { profile, services: await ownServices(c),
    availability: await ownAvailability(c), locations: await ownLocations(c), categories: await professions(c), specialtyData: await specialties(c, profile?.profession_id ?? null) }; });
  if (!data.profile) redirect("/v2/account");
  const profession = data.categories.find(item => item.id === data.profile?.profession_id)?.name ?? "Profession pending";
  return <PractitionerProfileView privatePreview profile={{ ...data.profile, public_name: data.profile.public_name || "Your public name", title: data.profile.title || "Professional title", biography: data.profile.biography || "", profession_name: profession }} services={data.services.filter(item => item.active)} hours={data.availability} locations={data.locations.filter(item => item.active)} specialties={data.specialtyData.available.filter(item => data.specialtyData.selected.includes(item.id)).map(item => item.name)} />;
}
