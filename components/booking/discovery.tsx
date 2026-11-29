import Image from "next/image";
import Link from "next/link";
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  Baby,
  CalendarDays,
  Eye,
  Flower2,
  HeartPulse,
  MapPin,
  ScanFace,
  Smile,
  Stethoscope,
} from "lucide-react";
import {
  clinicDate,
  money,
  timeLabel,
  type DoctorProfile,
} from "@/lib/booking/types";
import { specialityKey, type searchFields } from "@/lib/booking/search";
import { DirectorySearch } from "./directory-search";

export function SearchForm({
  profiles,
  fields,
}: {
  profiles: DoctorProfile[] | null;
  fields?: ReturnType<typeof searchFields>;
}) {
  const cities = profiles && [...new Set(profiles.map((p) => p.city))].sort();
  const specialities = [...new Set(profiles?.map((p) => p.discipline))]
    .sort()
    .map((label) => ({ id: specialityKey(label), label }));
  return (
    <DirectorySearch
      key={JSON.stringify(fields ?? {})}
      cities={cities}
      specialities={specialities}
      fields={fields}
    />
  );
}

export function Portrait({
  p,
  large = false,
}: {
  p: DoctorProfile;
  large?: boolean;
}) {
  return (
    <div className={"care-portrait" + (large ? " large" : "")}>
      {p.portrait ? (
        <Image
          src={p.portrait}
          alt=""
          width={large ? 640 : 240}
          height={large ? 480 : 240}
          sizes={large ? "(max-width: 650px) 94vw, 400px" : "120px"}
        />
      ) : (
        <span aria-hidden="true">
          {p.doctor
            .replace(/^Dr\.?\s*/, "")
            .split(" ")
            .map((s) => s[0])
            .join("")}
        </span>
      )}
    </div>
  );
}

function Availability({ p }: { p: DoctorProfile }) {
  if (!p.next_open) return <>No times published</>;
  return (
    <time dateTime={p.next_open}>
      {clinicDate(p.next_open, {
        weekday: "short",
        day: "numeric",
        month: "short",
      })}{" "}
      · {timeLabel(p.next_open)}
    </time>
  );
}

export function DoctorFeature({ p }: { p: DoctorProfile }) {
  const href = "/doctors/" + p.slug;
  return (
    <article className="care-feature">
      <Link
        href={href}
        className="care-feature-photo"
        tabIndex={-1}
        aria-hidden="true"
      >
        <Portrait p={p} large />
      </Link>
      <p className="care-disc">{p.discipline}</p>
      <h3>
        <Link href={href}>{p.doctor}</Link>
      </h3>
      <p className="care-place">
        {p.clinic}, {p.city}
      </p>
      <p className="care-next">
        <CalendarDays size={15} aria-hidden="true" />
        <span>
          {p.next_open && "Next visit · "}
          <Availability p={p} />
        </span>
      </p>
      <div className="care-feature-detail">
        <strong>
          {money(p.fee_cents)} <small>/ visit</small>
        </strong>
        <Link href={href}>
          View profile <ArrowUpRight size={15} />
          <span className="sr-only"> for {p.doctor}</span>
        </Link>
      </div>
    </article>
  );
}

export function DoctorCard({ p }: { p: DoctorProfile }) {
  const href = "/doctors/" + p.slug;
  return (
    <article className="care-result">
      <Link
        href={href}
        tabIndex={-1}
        aria-hidden="true"
        className="care-result-photo"
      >
        <Portrait p={p} />
      </Link>
      <div className="care-result-main">
        <p className="care-disc">{p.discipline}</p>
        <h3>
          <Link href={href}>{p.doctor}</Link>
        </h3>
        <p className="care-place">
          <MapPin size={15} aria-hidden="true" />
          {p.clinic}, {p.city}
        </p>
        <p className="care-next">
          <CalendarDays size={15} aria-hidden="true" />
          <span>
            Next visit{" "}
            <b>
              <Availability p={p} />
            </b>
          </span>
        </p>
      </div>
      <div className="care-result-action">
        <p>
          <strong>{money(p.fee_cents)}</strong> / visit
        </p>
        <Link href={href} className="care-view">
          View profile <ArrowRight size={15} />
          <span className="sr-only"> for {p.doctor}</span>
        </Link>
      </div>
    </article>
  );
}

const icons: Record<string, typeof Stethoscope> = {
  "General practice": Stethoscope,
  Dentistry: Smile,
  Gynaecology: Flower2,
  Paediatrics: Baby,
  Ophthalmology: Eye,
  Dermatology: ScanFace,
  Cardiology: HeartPulse,
};

export function Specialities({ profiles }: { profiles: DoctorProfile[] | null }) {
  const categories = profiles
    ? [...new Set(profiles.map((p) => p.discipline))]
    : Object.keys(icons);
  return (
    <section
      className="care-wrap care-specialty-section"
      aria-labelledby="care-specialties-title"
    >
      <div className="care-specialty-intro">
        <h2 id="care-specialties-title">
          Browse by <br />
          speciality
        </h2>
        <Link href="/doctors" className="care-textlink">
          Explore the directory <ArrowRight size={17} />
        </Link>
      </div>
      <div className="care-specialties">
        {categories.map((name) => {
          const Icon = icons[name] ?? Activity;
          return (
            <Link
              key={name}
              href={"/doctors?speciality=" + specialityKey(name)}
            >
              <Icon size={23} aria-hidden="true" />
              <span>{name}</span>
              <ArrowUpRight size={15} aria-hidden="true" />
            </Link>
          );
        })}
      </div>
    </section>
  );
}
