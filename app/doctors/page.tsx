import Link from "next/link";
import { ArrowRight, SearchX } from "lucide-react";
import { requireRole } from "@/lib/booking/session";
import { directoryFor } from "@/lib/booking/store";
import {
  searchDoctors,
  searchFields,
  type SearchParams,
} from "@/lib/booking/search";
import { PatientFrame } from "@/components/booking/patient-frame";
import { DoctorCard, SearchForm } from "@/components/booking/discovery";

export const metadata = { title: "Find a doctor | MedBook Zimbabwe" };

export default async function DoctorsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const fields = searchFields(await searchParams);
  const query = new URLSearchParams(
    Object.entries(fields).filter(([, value]) => value),
  );
  const actor = await requireRole(
    "patient",
    "/doctors" + (query.size ? "?" + query : ""),
  );
  const profiles = await directoryFor(actor);
  const matches = searchDoctors(profiles, fields);
  return (
    <PatientFrame actor={actor} section="Find a doctor">
      <div className="care-directory-head">
        <div className="care-wrap">
          <h1>Doctor directory</h1>
          <p>
            Compare clinics, consultation fees and available appointment times.
          </p>
        </div>
      </div>
      <div className="care-wrap care-directory">
        <aside
          className="care-filter-panel"
          aria-labelledby="care-filter-title"
        >
          <h2 id="care-filter-title">Search &amp; filters</h2>
          <SearchForm profiles={profiles} fields={fields} />
        </aside>
        <section className="care-results" aria-labelledby="care-results-title">
          <div className="care-results-head">
            <h2 id="care-results-title">
              {matches.length} {matches.length === 1 ? "doctor" : "doctors"}{" "}
              found
            </h2>
            <span>Times in CAT (UTC+2)</span>
          </div>
          {matches.length ? (
            matches.map((p) => <DoctorCard key={p.slug} p={p} />)
          ) : (
            <div className="care-empty">
              <SearchX size={30} aria-hidden="true" />
              <h3>No matching doctors</h3>
              <p>Try a different name, city or speciality.</p>
              <Link href="/doctors" className="care-textlink">
                Show all doctors <ArrowRight size={17} />
              </Link>
            </div>
          )}
        </section>
      </div>
    </PatientFrame>
  );
}
