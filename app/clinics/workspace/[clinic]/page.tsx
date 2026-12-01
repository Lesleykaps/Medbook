import { notFound } from "next/navigation";
import { ClinicDetails } from "@/components/booking/clinic-directory";
import { requireRole } from "@/lib/booking/session";
import { directoryFor } from "@/lib/booking/store";
import { clinicUrl, type SearchParams } from "@/lib/booking/search";
export const metadata = {
  title: "Your clinic | MedBook Zimbabwe",
  robots: { index: false, follow: false },
};
export default async function WorkspaceClinic({
  params,
  searchParams,
}: {
  params: Promise<{ clinic: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const [{ clinic }, query] = await Promise.all([params, searchParams]);
  const actor = await requireRole("patient", clinicUrl(clinic, "workspace"));
  const profiles = (await directoryFor(actor)).filter(
    (p) => p.clinic_key === clinic,
  );
  if (!profiles.length) notFound();
  return (
    <ClinicDetails
      actor={actor}
      profiles={profiles}
      scope="workspace"
      review={actor.demo}
      query={query}
    />
  );
}
