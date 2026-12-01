import { notFound } from "next/navigation";
import { DoctorProfileView } from "@/components/booking/doctor-profile";
import { PublicStructuredData } from "@/components/booking/public-structured-data";
import {
  clinicUrl,
  directoryOrigin,
  directoryPage,
  directoryQuery,
  resultId,
  resultsUrl,
  searchFields,
  type SearchParams,
} from "@/lib/booking/search";
import { checkRole, sessionActor } from "@/lib/booking/session";
import { discoveryMetadata, publicListings } from "@/lib/discovery/context";
import { professionalCheck } from "@/lib/discovery/professional-check";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ clinic: string; slug: string }>;
}) {
  const { clinic, slug } = await params;
  const {
    profiles: [p],
    mode,
  } = await publicListings(clinic, slug);
  if (!p)
    return {
      title: "Doctor profile | MedBook Zimbabwe",
      robots: { index: false },
    };
  return discoveryMetadata(
    p.doctor + " · " + p.clinic + " | MedBook Zimbabwe",
    p.discipline +
      " at " +
      p.clinic +
      " in " +
      p.city +
      ". See the consultation fee and available appointments.",
    clinicUrl(clinic, "public") + "/" + encodeURIComponent(slug),
    mode === "published",
  );
}

export default async function PublishedProfile({
  params,
  searchParams,
}: {
  params: Promise<{ clinic: string; slug: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const [{ clinic, slug }, query, actor] = await Promise.all([
    params,
    searchParams,
    sessionActor(),
  ]);
  if (actor) checkRole(actor, "patient");
  const {
    profiles: [p],
    mode,
  } = await publicListings(clinic, slug);
  if (!p) notFound();
  const fields = searchFields(query),
    page = directoryPage(query.page);
  const from = directoryOrigin(query.from);
  const fromClinic = from === "clinic" || from === "clinic-results";
  const clinicHref =
    clinicUrl(clinic, "public") +
    directoryQuery(
      fields,
      page,
      from === "clinic-results" ? "results" : undefined,
    );
  const back = fromClinic
    ? clinicHref
    : resultsUrl(fields, page, "public") + "#" + resultId(p, "public");
  return (
    <>
      <PublicStructuredData mode={mode} profile={p} practitioner />
      <DoctorProfileView
        actor={actor}
        profile={p}
        review={mode === "review"}
        registration={await professionalCheck(mode, { clinic, slug })}
        clinicHref={clinicHref}
        back={back}
        backLabel={fromClinic ? "Back to clinic" : "Back to results"}
        book={
          clinicUrl(clinic, "public") +
          "/" +
          encodeURIComponent(slug) +
          "/book" +
          directoryQuery(fields, page, from)
        }
      />
    </>
  );
}
