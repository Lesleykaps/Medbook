import Link from "next/link";
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  Baby,
  Building2,
  Eye,
  Flower2,
  HeartPulse,
  MapPin,
  ScanFace,
  Smile,
  Stethoscope,
} from "lucide-react";
import {
  clinicUrl,
  directoryPage,
  providerUrl,
  resultsUrl,
  searchDoctors,
  searchFields,
  specialityKey,
  type DirectoryScope,
  type SearchParams,
} from "@/lib/booking/search";
import { clinicsFrom, disciplinesFrom } from "@/lib/discovery/catalogue";
import { money, type Actor, type DirectoryProfile } from "@/lib/booking/types";
import { PatientFrame } from "./patient-frame";
import { DoctorResult } from "./doctor-results";
import { Availability } from "./discovery";

const icons: Record<string, typeof Stethoscope> = {
  "General practice": Stethoscope,
  Dentistry: Smile,
  Gynaecology: Flower2,
  Paediatrics: Baby,
  Ophthalmology: Eye,
  Dermatology: ScanFace,
  Cardiology: HeartPulse,
};
export function SpecialityLinks({
  names,
  scope,
}: {
  names: string[];
  scope: DirectoryScope;
}) {
  return (
    <ul className="market-specialities">
      {names.map((name) => {
        const Icon = icons[name] ?? Activity;
        return (
          <li key={name}>
            <Link
              href={resultsUrl(
                searchFields({ speciality: specialityKey(name) }),
                1,
                scope,
              )}
            >
              <Icon size={21} aria-hidden="true" />
              <span>{name}</span>
              <ArrowUpRight size={16} aria-hidden="true" />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export function ClinicList({
  clinics,
  scope,
}: {
  clinics: ReturnType<typeof clinicsFrom>;
  scope: DirectoryScope;
}) {
  return (
    <ul className="market-clinics">
      {clinics.map((c) => {
        const sorted = searchDoctors(c.providers, searchFields({}));
        const fees = c.providers.map((p) => p.fee_cents);
        const min = Math.min(...fees);
        return (
          <li key={c.key}>
            <div className="market-clinic-identity">
              <span className="market-facility-icon">
                <Building2 size={23} aria-hidden="true" />
              </span>
              <div>
                <h3>{c.name}</h3>
                <p>
                  <MapPin size={14} aria-hidden="true" />
                  {c.city}
                </p>
                <p className="clinic-services">{[...new Set(c.providers.map(p => p.discipline))].join(" · ")}</p>
              </div>
            </div>
            <div className="market-clinic-detail">
              <span>Consultation fee</span>
              <strong>
                {fees.some((f) => f !== min) && "From "}
                {money(min)}
              </strong>
            </div>
            <div className="market-clinic-detail">
              <span>Next available · CAT</span>
              <strong>
                <Availability p={sorted[0]} />
              </strong>
            </div>
            <Link className="market-link" href={clinicUrl(c.key, scope)}>
              View clinic<span className="sr-only"> {c.name}</span>
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export function DirectoryEmpty({ scope }: { scope: DirectoryScope }) {
  return (
    <div className="market-empty">
      <Building2 size={24} aria-hidden="true" />
      <h2>
        {scope === "public"
          ? "Public clinic listings are being prepared"
          : "Your clinic hasn’t listed a doctor yet"}
      </h2>
      <p>
        {scope === "public"
          ? "If you have a clinic invitation, sign in to see the doctors available to your account."
          : "Your clinic’s available services will appear here when its roster is ready."}
      </p>
      {scope === "public" && (
        <Link href="/access" className="market-link">
          Sign in to your clinic <ArrowRight size={16} aria-hidden="true" />
        </Link>
      )}
    </div>
  );
}

export function ClinicDetails({
  actor,
  profiles,
  scope,
  review,
  query,
  faq = [],
}: {
  actor: Actor | null;
  profiles: DirectoryProfile[];
  scope: DirectoryScope;
  review: boolean;
  query: SearchParams;
  faq?: {question:string;answer:string}[];
}) {
  const clinic = profiles[0];
  const fields = searchFields(query),
    page = directoryPage(query.page);
  const fromSearch = query.from === "results";
  const doctors = searchDoctors(profiles, searchFields({}));
  const clinicIndex = scope === "public" ? "/clinics?view=public" : "/clinics";
  return (
    <PatientFrame actor={actor} section="Clinics" review={review}>
      <div className="market-page">
        <header className="market-index-head">
          <div className="market-wrap">
            <Link
              className="market-link"
              href={fromSearch ? resultsUrl(fields, page, scope) : clinicIndex}
            >
              ← {fromSearch ? "Back to results" : "All clinics"}
            </Link>
            <p className="market-place">
              <MapPin size={16} aria-hidden="true" />
              {clinic.city}, Zimbabwe
            </p>
            <h1>{clinic.clinic}</h1>
            <p>{disciplinesFrom(profiles).join(" · ")}</p>
          </div>
        </header>
        <div className="market-wrap market-clinic-body">
          <section aria-labelledby="clinic-doctors">
            <h2 id="clinic-doctors">Doctors at this clinic</h2>
            <div className="market-doctors dd-page">
              {doctors.map((p) => {
                const href = providerUrl(
                  p,
                  scope,
                  fields,
                  page,
                  fromSearch ? "clinic-results" : "clinic",
                );
                return (
                  <DoctorResult
                    key={p.slug}
                    scope={scope}
                    profile={p}
                    inClinic
                    href={href}
                  />
                );
              })}
            </div>
          </section>
          <aside className="market-location">
            <Building2 size={24} aria-hidden="true" />
            <h2>Visit information</h2>
            <dl>
              <div>
                <dt>Consultation fees</dt>
                <dd>
                  {[...new Set(profiles.map((p) => p.fee_cents))]
                    .sort((a, b) => a - b)
                    .map(money)
                    .join(" · ")}
                </dd>
              </div>
              <div>
                <dt>Appointment times</dt>
                <dd>Central Africa Time (UTC+2)</dd>
              </div>
            </dl>
            {faq.length > 0 && (
              <section className="market-clinic-questions">
                <h3>Clinic questions</h3>
                {faq.map(({ question, answer }) => (
                  <details key={question}>
                    <summary>{question}</summary>
                    <p>{answer}</p>
                  </details>
                ))}
              </section>
            )}
          </aside>
        </div>
      </div>
    </PatientFrame>
  );
}
