import { notFound } from "next/navigation";
import { publicPractitioner } from "@/lib/v2/marketplace";
import { PractitionerProfileView } from "@/components/v2/practitioner-profile";

export const dynamic = "force-dynamic";
export default async function PractitionerProfile({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const data = await publicPractitioner(slug);
  if (!data) notFound();
  return <PractitionerProfileView profile={data.profile} services={data.services} hours={data.hours} locations={data.locations} specialties={data.specialties.map(item => item.name)} />;
}
