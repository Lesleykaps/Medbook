import { notFound } from "next/navigation";
import { ClinicDetails } from "@/components/booking/clinic-directory";
import { PublicStructuredData } from "@/components/booking/public-structured-data";
import { publishedFaq } from "@/lib/platform/content";
import { checkRole, sessionActor } from "@/lib/booking/session";
import { clinicUrl, type SearchParams } from "@/lib/booking/search";
import { discoveryMetadata, publicListings } from "@/lib/discovery/context";
export async function generateMetadata({
  params,
}: {
  params: Promise<{ clinic: string }>;
}) {
  const { clinic } = await params;
  const {
    profiles: [listing],
    mode,
  } = await publicListings(clinic);
  if (!listing)
    return { title: "Clinic | MedBook Zimbabwe", robots: { index: false } };
  return discoveryMetadata(
    listing.clinic + " | MedBook Zimbabwe",
    "Browse doctors, consultation fees and available appointments at " +
      listing.clinic +
      " in " +
      listing.city +
      ".",
    clinicUrl(clinic, "public"),
    mode === "published",
  );
}
export default async function ClinicPage({
  params,
  searchParams,
}: {
  params: Promise<{ clinic: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const [{ clinic }, query, actor] = await Promise.all([
    params,
    searchParams,
    sessionActor(),
  ]);
  if (actor) checkRole(actor, "patient");
  const { profiles, mode } = await publicListings(clinic);
  if (!profiles.length) notFound();
  const faq = await publishedFaq(mode, clinic);
  return (
    <>
      <PublicStructuredData mode={mode} profile={profiles[0]} />
      <ClinicDetails
        actor={actor}
        profiles={profiles}
        scope="public"
        faq={faq}
        review={mode === "review"}
        query={query}
      />
    </>
  );
}
