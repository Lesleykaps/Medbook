import Image from "next/image";
import Link from "next/link";
import { ArrowRight, MapPin } from "lucide-react";
import { checkRole, sessionActor } from "@/lib/booking/session";
import { directoryFor } from "@/lib/booking/store";
import { PatientFrame } from "@/components/booking/patient-frame";
import {
  DoctorFeature,
  SearchForm,
  Specialities,
} from "@/components/booking/discovery";

export const metadata = { title: "MedBook Zimbabwe | Find a doctor" };

export default async function HomePage() {
  const actor = await sessionActor();
  if (actor) checkRole(actor, "patient");
  const profiles = actor ? await directoryFor(actor) : null;
  return (
    <PatientFrame actor={actor} section="Home">
      <section className="care-home-hero" aria-labelledby="care-home-title">
        <Image
          src="/clinic-editorial.webp"
          alt="A clinician listening to a patient during a consultation"
          fill
          sizes="100vw"
          priority
          className="care-hero-photo"
        />
        <div className="care-wrap care-hero-body">
          <p className="care-region">
            <MapPin size={15} aria-hidden="true" /> Zimbabwe
          </p>
          <h1 id="care-home-title">
            Find your doctor
            <br />
            <em>closer to home.</em>
          </h1>
          <p className="care-hero-lede">
            Explore local doctors, choose a time to visit,
            <br className="care-desktop-break" /> and review your payment options.
          </p>
        </div>
      </section>
      <div className="care-wrap care-home-search-wrap">
        <SearchForm profiles={profiles} />
      </div>
      <Specialities profiles={profiles} />
      {profiles && profiles.length > 0 && (
        <section className="care-feature-section">
          <div className="care-wrap">
            <div className="care-section-head">
              <h2>Meet the doctors</h2>
              <Link href="/doctors" className="care-textlink">
                All doctors <ArrowRight size={17} />
              </Link>
            </div>
            <div className="care-feature-grid">
              {profiles.slice(0, 3).map((p) => (
                <DoctorFeature key={p.slug} p={p} />
              ))}
            </div>
          </div>
        </section>
      )}
    </PatientFrame>
  );
}
