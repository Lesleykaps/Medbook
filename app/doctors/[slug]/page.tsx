import { notFound } from "next/navigation";
import { DoctorProfileView } from "@/components/booking/doctor-profile";
import {
  clinicUrl,
  directoryOrigin,
  directoryQuery,
  directoryPage,
  directoryUrl,
  searchFields,
  type SearchParams,
} from "@/lib/booking/search";
import { requireRole } from "@/lib/booking/session";
import { directoryFor, profileHours } from "@/lib/booking/store";
import { directoryMode } from "@/lib/discovery/context";
import { professionalCheck } from "@/lib/discovery/professional-check";

export const metadata = {
  title: "Doctor profile | MedBook Zimbabwe",
  robots: { index: false },
};

export default async function DoctorPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const fields = searchFields(query),
    page = directoryPage(query.page);
  const from = directoryOrigin(query.from);
  const actor = await requireRole(
    "patient",
    directoryUrl(fields, page, slug, false, from),
  );
  const [[p], mode] = await Promise.all([
    directoryFor(actor, slug),
    directoryMode(),
  ]);
  if (!p) notFound();
  const clinicHref =
    clinicUrl(p.clinic_key, "workspace") +
    directoryQuery(
      fields,
      page,
      from === "clinic-results" ? "results" : undefined,
    );
  const fromClinic = from === "clinic" || from === "clinic-results";
  const [hours, registration] = await Promise.all([
    profileHours(actor, p.doctor_id),
    professionalCheck(mode, { patient: actor, slug }),
  ]);
  return (
    <DoctorProfileView
      actor={actor}
      profile={p}
      hours={hours}
      registration={registration}
      clinicHref={clinicHref}
      book={directoryUrl(fields, page, slug, true, from)}
      backLabel={fromClinic ? "Back to clinic" : "Back to results"}
      back={
        fromClinic
          ? clinicHref
          : directoryUrl(fields, page) + "#result-" + p.slug
      }
    />
  );
}
