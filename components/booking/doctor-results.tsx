import { Suspense } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Clock3,
  MapPin,
  Search,
  SearchX,
  X,
} from "lucide-react";
import { PatientFrame } from "@/components/booking/patient-frame";
import { Availability, Portrait } from "@/components/booking/discovery";
import { DoctorFilters, DoctorSort } from "@/components/booking/doctor-filters";
import {
  resultsUrl,
  providerUrl,
  clinicUrl,
  resultId,
  directoryQuery,
  doctorsPerPage,
  searchDoctors,
  specialityKey,
  type DirectoryFields,
  type DirectoryScope,
} from "@/lib/booking/search";
import { money, type DirectoryProfile, type Actor } from "@/lib/booking/types";

export function DoctorResult({
  profile: p,
  href,
  scope,
  clinicHref,
  inClinic = false,
}: {
  profile: DirectoryProfile;
  scope: DirectoryScope;
  clinicHref?: string;
  inClinic?: boolean;
  href: string;
}) {
  const [profilePath, query] = href.split("?");
  const bookingHref = profilePath + "/book" + (query ? "?" + query : "");
  return (
    <article
      className="dd-result"
      id={resultId(p, scope)}
      aria-labelledby={"name-" + resultId(p, scope)}
    >
      <div className="dd-identity">
        <Portrait p={p} sizes="(max-width: 599px) 64px, 88px" />
        <div>
          <p className="dd-speciality">{p.discipline}</p>
          <h3 id={"name-" + resultId(p, scope)}>{p.doctor}</h3>
          <p className="dd-location">
            {inClinic ? (
              <Clock3 size={15} aria-hidden="true" />
            ) : (
              <MapPin size={15} aria-hidden="true" />
            )}
            {inClinic ? (
              <span>
                {p.visit} · {p.minutes} minutes
              </span>
            ) : clinicHref ? (
              <Link className="listing-clinic" href={clinicHref}>
                {p.clinic}, {p.city}
              </Link>
            ) : (
              <span>
                {p.clinic}, {p.city}
              </span>
            )}
          </p>
          <p className="dd-booking-policy">
            {p.booking_mode === "request"
              ? "Request to book"
              : "Instant booking"}
          </p>
        </div>
      </div>
      <div className="dd-result-data">
        <dl>
          <div>
            <dt>Consultation fee</dt>
            <dd className="dd-price">{money(p.fee_cents)}</dd>
          </div>
          <div>
            <dt>Next available</dt>
            <dd className="dd-next">
              <Availability p={p} />
            </dd>
          </div>
        </dl>
        <div className="directory-actions">
        <Link
          prefetch={false}
          className="dd-button dd-profile-link"
          href={href}
        >
          View profile <ArrowRight size={16} aria-hidden="true" />
          <span className="sr-only"> for {p.doctor}</span>
        </Link>
          {p.next_open && <Link prefetch={false} className="dd-button dd-primary" href={bookingHref}>Choose a time<span className="sr-only"> with {p.doctor}</span></Link>}
        </div>
      </div>
    </article>
  );
}

export function DoctorResults({
  actor,
  profiles,
  scope,
  fields,
  requestedPage,
  review = false,
  browseAll = false,
}: {
  actor: Actor | null;
  profiles: DirectoryProfile[] | Promise<DirectoryProfile[]>;
  scope: DirectoryScope;
  fields: DirectoryFields;
  requestedPage: number;
  review?: boolean;
  browseAll?: boolean;
}) {
  const base = scope === "public" ? "/find-care" : "/doctors";
  return (
    <PatientFrame actor={actor} section="Find a doctor" review={review}>
      <div className={scope === "public" ? "dd-page modern-directory" : "dd-page"}>
        <header className="dd-directory-header">
          <div className="dd-wrap">
            <div className="dd-intro-copy">
              <p className="dd-region">
                <MapPin size={15} aria-hidden="true" /> Zimbabwe
              </p>
              <h1>{scope === "public" ? <>Find a doctor <em>for your needs.</em></> : "Find a doctor"}</h1>
              <p className="dd-lede">
                {browseAll
                  ? "Browse doctors available through your clinic."
                  : "Compare consultation fees and find a time that works for you."}
              </p>
              {browseAll && (
                <Link
                  className="dd-text"
                  href={resultsUrl(fields, 1, "public")}
                >
                  Search all MedBook clinics{" "}
                  <ArrowRight size={16} aria-hidden="true" />
                </Link>
              )}
            </div>
            <div className="dd-search-row">
              <form
                method="get"
                action={base}
                className="dd-search"
                role="search"
                aria-label="Doctor search"
              >
                <label htmlFor="dd-search" className="directory-label">
                  Doctor, speciality or clinic
                </label>
                <Search size={21} aria-hidden="true" />
                <input
                  key={fields.q}
                  id="dd-search"
                  type="search"
                  name="q"
                  defaultValue={fields.q}
                  placeholder="Doctor, speciality or clinic"
                  maxLength={120}
                />
                {(
                  [
                    "city",
                    "speciality",
                    "sort",
                    "language",
                    "aid",
                    "maxFee",
                    "when",
                  ] as const
                ).map(
                  (key) =>
                    fields[key] && (
                      <input
                        key={key}
                        type="hidden"
                        name={key}
                        value={fields[key]}
                      />
                    ),
                )}
                <button className="dd-button dd-primary" type="submit">
                  Search
                </button>
              </form>
            </div>
          </div>
        </header>
        <Suspense fallback={<div className="dd-wrap dd-loading-results" role="status">Loading doctors and appointment times…</div>}>
          <FilteredResults profiles={profiles} scope={scope} fields={fields} requestedPage={requestedPage} />
        </Suspense>
      </div>
    </PatientFrame>
  );
}

async function FilteredResults({ profiles: listings, scope, fields, requestedPage }: {
  profiles: DirectoryProfile[] | Promise<DirectoryProfile[]>;
  scope: DirectoryScope;
  fields: DirectoryFields;
  requestedPage: number;
}) {
  const profiles = await listings;
  const base = scope === "public" ? "/find-care" : "/doctors";
  const url = (next: DirectoryFields, page = 1) =>
    resultsUrl(next, page, scope);
  const matches = searchDoctors(profiles, fields);
  const pages = Math.max(1, Math.ceil(matches.length / doctorsPerPage));
  const page = Math.min(requestedPage, pages);
  const offset = (page - 1) * doctorsPerPage;
  const cities = [...new Set(profiles.map((p) => p.city))].sort();
  const specialities = [...new Set(profiles.map((p) => p.discipline))]
    .sort()
    .map((label) => ({ value: specialityKey(label), label }));
  return (
    <div className="dd-wrap dd-directory">
      {profiles.length > 0 && <>
      <DoctorFilters
        scope={scope}
        key={url(fields)}
        fields={fields}
        cities={cities}
        languages={[
          ...new Set(profiles.flatMap((p) => p.languages)),
        ].sort()}
        aidPlans={[
          ...new Set(profiles.flatMap((p) => p.medical_aid ?? [])),
        ].sort()}
        specialities={specialities}
      />
      <DoctorSort scope={scope} fields={fields} />
      </>}
      <div className="dd-results-title" aria-live="polite">
        <h2 id="dd-results-title">
          {matches.length} {matches.length === 1 ? "doctor" : "doctors"}{" "}
          found
        </h2>
        <span>
          <CalendarDays size={14} aria-hidden="true" /> Times in CAT (UTC+2)
        </span>
      </div>
      <section className="dd-list" aria-labelledby="dd-results-title">
        {(fields.city ||
          fields.speciality ||
          fields.language ||
          fields.aid ||
          fields.maxFee ||
          fields.when) && (
          <nav className="dd-applied" aria-label="Applied filters">
            {(
              [
                "city",
                "speciality",
                "aid",
                "language",
                "maxFee",
                "when",
              ] as const
            ).map((key) => {
              const label =
                key !== "speciality"
                  ? key === "maxFee" && fields.maxFee
                    ? "Up to USD " + fields.maxFee
                    : key === "when" && fields.when
                      ? "Within 7 days"
                      : fields[key]
                  : (specialities.find((s) => s.value === fields.speciality)
                      ?.label ?? fields.speciality);
              return (
                label && (
                  <Link
                    key={key}
                    className="dd-text"
                    href={url({ ...fields, [key]: "" })}
                    aria-label={"Remove " + label + " filter"}
                  >
                    {label}
                    <X size={15} aria-hidden="true" />
                  </Link>
                )
              );
            })}
          </nav>
        )}
        {matches.length ? (
          matches
            .slice(offset, offset + doctorsPerPage)
            .map((p) => (
              <DoctorResult
                scope={scope}
                clinicHref={
                  clinicUrl(p.clinic_key, scope) +
                  directoryQuery(fields, page, "results")
                }
                key={resultId(p, scope)}
                profile={p}
                href={providerUrl(p, scope, fields, page)}
              />
            ))
        ) : (
          <div className="dd-empty">
            <SearchX aria-hidden="true" size={29} />
            <h3>
              {profiles.length
                ? "No matching doctors"
                : "No doctors listed yet"}
            </h3>
            <p>
              {profiles.length
                ? "Try another name, city or speciality."
                : scope === "public"
                  ? "Clinic-approved listings will appear here. Invited patients can sign in to see their clinic’s doctors."
                  : "Your clinic hasn’t listed a doctor for online booking yet."}
            </p>
            {profiles.length > 0 && (
              <Link href={base} className="dd-button dd-secondary">
                Show all doctors <ArrowRight size={16} />
              </Link>
            )}
          </div>
        )}
        {pages > 1 && (
          <nav className="dd-pagination" aria-label="Doctor results pages">
            {page > 1 && (
              <Link className="dd-text" href={url(fields, page - 1)}>
                <ArrowLeft size={16} /> Previous
              </Link>
            )}
            <span>
              Page {page} of {pages}
            </span>
            {page < pages && (
              <Link className="dd-text" href={url(fields, page + 1)}>
                Next <ArrowRight size={16} />
              </Link>
            )}
          </nav>
        )}
      </section>
    </div>
  );
}
