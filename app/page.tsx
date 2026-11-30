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
      <section
        className="home-hero site-container"
        aria-labelledby="care-home-title"
      >
        <div className="home-intro">
          <p className="home-place">
            <MapPin size={16} aria-hidden="true" /> Zimbabwe
          </p>
          <h1 id="care-home-title">
            Find the right healthcare provider for you.
          </h1>
          <p className="home-lede">
            Search your clinic’s doctors, compare consultation fees and choose a
            time for your visit.
          </p>
          <SearchForm profiles={profiles} />
        </div>
        <div className="home-image">
          <Image
            src="/clinic-editorial.webp"
            alt="A clinician listening to a patient during a consultation"
            fill
            priority
            unoptimized
            sizes="(min-width: 900px) 48vw, 100vw"
          />
        </div>
      </section>
      {profiles?.length ? (
        <Specialities profiles={profiles} />
      ) : (
        !actor && (
          <section
            className="home-follow site-container"
            aria-label="Manage your clinic visits"
          >
            <div>
              <h2>Already with a clinic?</h2>
              <p>
                Activate your invitation or sign in to see your appointments.
              </p>
            </div>
            <div>
              <Link href="/access/activate" className="ui-link">
                Activate an invitation
              </Link>
              <Link href="/appointments" className="ui-link" prefetch={false}>
                My appointments <ArrowRight size={16} aria-hidden="true" />
              </Link>
            </div>
          </section>
        )
      )}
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
