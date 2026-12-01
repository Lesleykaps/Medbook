import { Suspense } from "react";
import Image from "next/image";
import { locationKey } from "@/lib/discovery/locations";
import { MapPin } from "lucide-react";
import Link from "next/link";
import { PatientFrame } from "@/components/booking/patient-frame";
import {
  ClinicList,
  DirectoryEmpty,
} from "@/components/booking/clinic-directory";
import { clinicsFrom } from "@/lib/discovery/catalogue";
import {
  discoveryAudience,
  discoveryContext,
  discoveryMetadata,
} from "@/lib/discovery/context";
import { searchFields, type SearchParams } from "@/lib/booking/search";

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const query = await searchParams;
  const { actor, profiles } = await discoveryContext(query.view === "public");
  return discoveryMetadata(
    "Browse clinics | MedBook Zimbabwe",
    "Find clinics by city and compare the doctors and services available at each practice.",
    "/clinics",
    !actor && profiles.length > 0 && !query.city && !query.q,
  );
}

export default async function ClinicsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const query = await searchParams;
  const publicView = query.view === "public";
  const listings = discoveryContext(publicView);
  const { actor, review } = await discoveryAudience(publicView);
  return (
    <PatientFrame actor={actor} section="Clinics" review={review}>
      <div className="market-page modern-clinics">
        <header className="market-index-head">
          <div className="market-wrap">
            <picture className="clinic-hero-photo">
              <source
                media="(max-width: 767px)"
                srcSet="/clinic-architecture-small.webp"
              />
              <Image
                src="/clinic-architecture.webp"
                width={1040}
                height={693}
                loading="eager"
                fetchPriority="high"
                unoptimized
                alt=""
              />
            </picture>
            <p className="market-place">
              <MapPin size={16} aria-hidden="true" />
              Zimbabwe
            </p>
            <h1>
              Discover <em>healthcare clinics.</em>
            </h1>
            <p>
              Find a practice by city and see the doctors you can book there.
            </p>
          </div>
        </header>
        <Suspense
          fallback={
            <div className="market-wrap" role="status">
              Loading clinic listings…
            </div>
          }
        >
          <ClinicListings listings={listings} query={query} />
        </Suspense>
      </div>
    </PatientFrame>
  );
}

async function ClinicListings({
  listings,
  query,
}: {
  listings: ReturnType<typeof discoveryContext>;
  query: SearchParams;
}) {
  const { actor, scope, profiles } = await listings;
  const clinics = clinicsFrom(profiles);
  const city = searchFields(query).city;
  const cities = [...new Set(clinics.map((c) => c.city))].sort();
  const term = searchFields(query).q;
  const matches = clinics.filter(
    (c) =>
      (!city || city.toLowerCase() === c.city.toLowerCase()) &&
      [c.name, ...c.providers.flatMap((p) => [p.discipline, p.visit])].some(
        (value) => value.toLowerCase().includes(term.toLowerCase()),
      ),
  );
  const all = scope === "public" && actor ? "/clinics?view=public" : "/clinics";
  return (
    <>
      {clinics.length > 0 && (
        <div className="clinic-search-band">
          <div className="market-wrap clinic-search-strip">
            <form className="market-city-filter" action="/clinics" method="get">
              {scope === "public" && actor && (
                <input type="hidden" name="view" value="public" />
              )}
              <label>
                Clinic or service
                <input
                  name="q"
                  type="search"
                  defaultValue={term}
                  maxLength={120}
                />
              </label>
              <label>
                City{" "}
                <select
                  name="city"
                  defaultValue={
                    cities.find(
                      (c) => c.toLowerCase() === city.toLowerCase(),
                    ) ?? city
                  }
                >
                  <option value="">All cities</option>
                  {city &&
                    !cities.some(
                      (c) => c.toLowerCase() === city.toLowerCase(),
                    ) && <option value={city}>{city}</option>}
                  {cities.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>
              <button className="market-secondary" type="submit">
                Search clinics
              </button>
            </form>
          </div>
        </div>
      )}
      <div className="market-wrap market-sections">
        {scope === "public" && cities.length > 0 && (
          <nav className="patient-footer-links" aria-label="Explore cities">
            {cities
              .filter((city) => locationKey(city))
              .map((city) => (
                <Link
                  className="market-link"
                  key={city}
                  href={"/locations/" + locationKey(city)}
                >
                  {city}
                </Link>
              ))}
          </nav>
        )}
        {clinics.length > 0 ? (
          <section aria-labelledby="clinic-count">
            <div className="market-section-title">
              <h2 id="clinic-count">
                {matches.length} {matches.length === 1 ? "clinic" : "clinics"}
              </h2>
            </div>
            {matches.length ? (
              <ClinicList clinics={matches} scope={scope} />
            ) : (
              <div className="market-empty">
                <h3>No clinics match your search</h3>
                <Link href={all} className="market-link">
                  Show all clinics
                </Link>
              </div>
            )}
          </section>
        ) : (
          <DirectoryEmpty scope={scope} />
        )}
      </div>
    </>
  );
}
