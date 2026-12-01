import { DoctorResults } from "@/components/booking/doctor-results";
import {
  directoryPage,
  searchFields,
  type SearchParams,
} from "@/lib/booking/search";
import { discoveryContext, discoveryMetadata } from "@/lib/discovery/context";
import "../doctors/doctors.css";

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const [{ profiles }, query] = await Promise.all([
    discoveryContext(true),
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
    discoveryContext(true),
    searchParams,
  ]);
  return (
    <DoctorResults
      {...context}
      fields={searchFields(params)}
      requestedPage={directoryPage(params.page)}
    />
  );
}
