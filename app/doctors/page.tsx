import { DoctorResults } from "@/components/booking/doctor-results";
import {
  directoryPage,
  directoryUrl,
  searchFields,
  type SearchParams,
} from "@/lib/booking/search";
import { requireRole } from "@/lib/booking/session";
import { directoryFor } from "@/lib/booking/store";
import { directoryMode } from "@/lib/discovery/context";

export const metadata = {
  title: "Find a doctor | MedBook Zimbabwe",
  robots: { index: false },
};

export default async function DoctorsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const fields = searchFields(params);
  const page = directoryPage(params.page);
  const actor = await requireRole("patient", directoryUrl(fields, page));
  const [profiles, mode] = await Promise.all([
    directoryFor(actor),
    directoryMode(),
  ]);
  return (
    <DoctorResults
      actor={actor}
      profiles={profiles}
      browseAll={
        !actor.demo &&
        process.env.MEDBOOK_PATIENT_SIGNUP === "1" &&
        mode !== "off"
      }
      scope="workspace"
      fields={fields}
      requestedPage={page}
    />
  );
}
