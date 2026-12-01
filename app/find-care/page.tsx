import { DoctorResults } from "@/components/booking/doctor-results";
import {
  directoryPage,
  searchFields,
  type SearchParams,
} from "@/lib/booking/search";
import { discoveryAudience, discoveryMetadata, publicListings } from "@/lib/discovery/context";
import "../doctors/doctors.css";

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const [{ profiles }, query] = await Promise.all([
    publicListings(),
    searchParams,
  ]);
  return discoveryMetadata(
    "Find a doctor | MedBook Zimbabwe",
    "Search approved clinic listings by city or speciality and compare available appointments.",
    "/find-care",
    profiles.length > 0 && Object.keys(query).length === 0,
  );
}

export default async function FindCarePage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const [context, params] = await Promise.all([
    discoveryAudience(true),
    searchParams,
  ]);
  return (
    <DoctorResults
      {...context}
      profiles={publicListings().then((listing) => listing.profiles)}
      fields={searchFields(params)}
      requestedPage={directoryPage(params.page)}
    />
  );
}
