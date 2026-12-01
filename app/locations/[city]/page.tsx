import Link from "next/link";
import { notFound } from "next/navigation";
import { PatientFrame } from "@/components/booking/patient-frame";
import { ClinicList } from "@/components/booking/clinic-directory";
import { clinicsFrom } from "@/lib/discovery/catalogue";
import { publicListings, discoveryMetadata } from "@/lib/discovery/context";
import { locationKey } from "@/lib/discovery/locations";
import { sessionActor } from "@/lib/booking/session";
type Props = { params: Promise<{ city: string }> };
async function cityData(params: Props["params"]) {
  const [{ city }, { mode, profiles }] = await Promise.all([
    params,
    publicListings(),
  ]);
  const clinics = clinicsFrom(profiles).filter(
    (item) => locationKey(item.city) === city,
  );
  if (!clinics.length) notFound();
  return { clinics, name: clinics[0].city, city, mode };
}
export async function generateMetadata({ params }: Props) {
  const { name, city } = await cityData(params);
  return discoveryMetadata(
    "Doctors and clinics in " + name + " | MedBook",
    "Explore clinics, fees and appointment times in " + name + ".",
    "/locations/" + city,
    true,
  );
}
export default async function Location({ params }: Props) {
  const [{ name, clinics, mode }, actor] = await Promise.all([
    cityData(params),
    sessionActor(),
  ]);
  return (
    <PatientFrame
      actor={actor?.role === "patient" ? actor : null}
      section="Clinics"
      review={mode === "review"}
    >
      <div className="market-page">
        <header className="market-index-head">
          <div className="market-wrap">
            <Link className="market-link" href="/clinics">
              All clinics
            </Link>
            <h1>Clinics in {name}</h1>
            <p>
              Compare practices, doctors and available appointments in {name}.
            </p>
          </div>
        </header>
        <section
          className="market-wrap market-sections"
          aria-label="Published clinics"
        >
          <ClinicList clinics={clinics} scope="public" />
        </section>
      </div>
    </PatientFrame>
  );
}
