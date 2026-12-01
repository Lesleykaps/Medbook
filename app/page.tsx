import Image from "next/image";
import { Suspense } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CalendarCheck2,
  CalendarDays,
  MapPin,
  Search,
} from "lucide-react";
import { PatientFrame } from "@/components/booking/patient-frame";
import { DirectorySearch } from "@/components/booking/directory-search";
import {

  DirectoryEmpty,
  SpecialityLinks,
} from "@/components/booking/clinic-directory";
import { locationKey } from "@/lib/discovery/locations";
import { clinicsFrom, disciplinesFrom } from "@/lib/discovery/catalogue";
import { discoveryAudience, discoveryContext, discoveryMetadata } from "@/lib/discovery/context";

export async function generateMetadata() {
  const { actor } = await discoveryAudience(false);
  return discoveryMetadata(
    "MedBook Zimbabwe | Find a doctor",
    "Browse clinics and specialities in Zimbabwe, compare consultation fees and choose an available appointment.",
    "/",
    !actor,
  );
}

const bookingSteps = [
  {
    icon: Search,
    title: "Find your doctor",
    copy: "Compare doctors by speciality, location and fee.",
  },
  {
    icon: CalendarDays,
    title: "Choose a time",
    copy: "Open a doctor’s profile to see the clinic’s available appointments.",
  },
  {
    icon: CalendarCheck2,
    title: "Review your visit",
    copy: "Check your time and fee. Track the confirmation or clinic review in My appointments.",
  },
];

async function homeListings() {
  const { profiles, scope } = await discoveryContext();
  const clinics = clinicsFrom(profiles);
  return {
    scope,
    clinics,
    names: disciplinesFrom(profiles),
    cities: [...new Set(clinics.map((clinic) => clinic.city))].sort(),
  };
}

async function FeaturedClinics({ listings }: { listings: ReturnType<typeof homeListings> }) {
  const { names, clinics, cities, scope } = await listings;
  return (
    <>
      {names.length > 0 && (
        <section aria-labelledby="home-specialities">
          <div className="market-section-title">
            <h2 id="home-specialities">Browse by speciality</h2>
            <Link className="market-link" href="/specialties">
              All specialities <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </div>
          <SpecialityLinks names={names.slice(0, 6)} scope={scope} />
        </section>
      )}
      {clinics.length ? (
        <section aria-labelledby="home-clinics">
          <div className="market-section-title">
            <h2 id="home-clinics">Healthcare in your community</h2>
            <Link className="market-link" href="/clinics">
              All clinics <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </div>
          <ul className="community-grid">{cities.slice(0,3).map(city => (
            <li key={city}><Link href={scope === "public" && locationKey(city) ? "/locations/"+locationKey(city) : "/clinics?city="+encodeURIComponent(city)}>
              <MapPin aria-hidden="true" />
              <span><strong>{city}</strong><small>{clinics.filter(clinic => clinic.city === city).slice(0, 2).map(clinic => clinic.name).join(" · ")}</small></span>
              <ArrowRight aria-hidden="true" />
            </Link></li>
          ))}</ul>
        </section>
      ) : (
        <DirectoryEmpty scope={scope} />
      )}
    </>
  );
}

const heroSizes = "(max-width: 750px) calc(100vw - 2rem), (max-width: 1280px) 46vw, 590px";
const heroSources = "/clinic-editorial-small.webp 800w, /clinic-editorial.webp 1774w";

export default async function HomePage() {
  const { actor, scope, review } = await discoveryAudience(false);
  const listings = homeListings();
  return (
    <PatientFrame actor={actor} section="Home" review={review}>
      <link rel="preload" as="image" imageSrcSet={heroSources} imageSizes={heroSizes} fetchPriority="high" />
      <div className="market-page">
        <header className="market-hero">
          <div className="market-wrap market-hero-grid">
            <div className="market-intro">
              <p className="market-place">
                <MapPin size={16} aria-hidden="true" /> Healthcare in Zimbabwe
              </p>
              <h1 id="care-home-title">
                Better healthcare.<br /> <em>Closer to you.</em>
              </h1>
              <p>
                Explore participating clinics, compare consultation fees and find out how to book your next visit.
              </p>
            </div>
            <div className="market-hero-photo">
              <picture>
                <source
                  type="image/webp"
                  srcSet={heroSources}
                  sizes={heroSizes}
                />
                <Image
                  src="/clinic-editorial.webp"
                  alt="A doctor and patient in conversation at a clinic"
                  fill
                  loading="eager"
                  fetchPriority="high"
                  unoptimized
                />
              </picture>
            </div>
            <DirectorySearch cities={listings.then((data) => data.cities)} scope={scope} />
          </div>
        </header>
        <div className="market-wrap market-sections">
          <Suspense fallback={<p className="market-pending-listings" role="status">Loading clinics and specialities…</p>}>
            <FeaturedClinics listings={listings} />
          </Suspense>
          <section className="market-how" aria-labelledby="home-how">
            <h2 id="home-how">How booking works</h2>
            <ol>
              {bookingSteps.map(({ icon: Icon, title, copy }) => (
                <li key={title}>
                  <Icon size={22} aria-hidden="true" />
                  <h3>{title}</h3>
                  <p>{copy}</p>
                </li>
              ))}
            </ol>
          </section>
          {!actor && (
            <section className="market-invite" aria-labelledby="home-practice">
              <div><h2 id="home-practice">Bring your practice to MedBook Pro.</h2><p>Bring your appointment diary, practitioners and front desk together.</p></div>
              <Link className="market-link" href="/for-providers">Explore MedBook Pro <ArrowRight size={16} aria-hidden="true"/></Link>
              <figure className="home-product"><Image src="/brand/pro-diary.webp" width={487} height={344} alt="A week in the MedBook Pro practice calendar" /><figcaption>Demo calendar · Fictional practice</figcaption></figure>
            </section>
          )}
          {!actor && (
            <section className="market-invite" aria-labelledby="home-account">
              <div>
                <h2 id="home-account">Already with a clinic?</h2>
                <p>
                  Activate your invitation or sign in to manage an appointment.
                </p>
              </div>
              <Link className="market-link" href="/access/activate">
                Activate an invitation{" "}
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
            </section>
          )}
        </div>
      </div>
    </PatientFrame>
  );
}
