import { PatientFrame } from "@/components/booking/patient-frame";
import {
  DirectoryEmpty,
  SpecialityLinks,
} from "@/components/booking/clinic-directory";
import { disciplinesFrom } from "@/lib/discovery/catalogue";
import { discoveryContext, discoveryMetadata } from "@/lib/discovery/context";

export async function generateMetadata() {
  const { actor, profiles } = await discoveryContext();
  return discoveryMetadata(
    "Browse by speciality | MedBook Zimbabwe",
    "Find doctors by speciality and compare consultation fees and appointments.",
    "/specialties",
    !actor && profiles.length > 0,
  );
}
export default async function SpecialtiesPage() {
  const { actor, profiles, scope, review } = await discoveryContext();
  return (
    <PatientFrame actor={actor} section="Find a doctor" review={review}>
      <div className="market-page">
        <header className="market-index-head">
          <div className="market-wrap">
            <h1>Browse by speciality</h1>
            <p>
              Choose a speciality to compare doctors, fees and available
              appointments.
            </p>
          </div>
        </header>
        <div className="market-wrap market-sections">
          {profiles.length ? (
            <SpecialityLinks names={disciplinesFrom(profiles)} scope={scope} />
          ) : (
            <DirectoryEmpty scope={scope} />
          )}
        </div>
      </div>
    </PatientFrame>
  );
}
