import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, MapPin } from "lucide-react";
import { Portrait } from "@/components/booking/discovery";
import { PatientBooking } from "@/components/booking/patient";
import { PatientFrame } from "@/components/booking/patient-frame";
import { requireRole } from "@/lib/booking/session";
import { directoryFor, emailModeFor, slotsFor } from "@/lib/booking/store";
import { walletAvailabilityFor } from "@/lib/payments/service";
import "../../patient-flow.css";

export const metadata = {
  title: "Doctor profile & booking | MedBook Zimbabwe",
};

export default async function DoctorPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const actor = await requireRole(
    "patient",
    "/doctors/" + encodeURIComponent(slug),
  );
  const [profile] = await directoryFor(actor, slug);
  if (!profile) notFound();
  const slots = await slotsFor(actor, profile.doctor_id, profile.visit_type_id);

  return (
    <PatientFrame actor={actor} section="Find a doctor">
      <div className="pf-page">
        <Link className="pf-back" href="/doctors">
          <ArrowLeft size={16} aria-hidden="true" /> Doctor directory
        </Link>
        <header className="pf-profile">
          <div className="pf-portrait">
            <Portrait p={profile} large />
          </div>
          <div className="pf-profile-name">
            <p className="pf-speciality">{profile.speciality}</p>
            <h1>{profile.doctor}</h1>
            <p className="pf-location">
              <MapPin size={16} aria-hidden="true" />
              {profile.clinic}, {profile.city}
            </p>
          </div>
          <p className="pf-bio">{profile.biography}</p>
          <dl className="pf-credentials">
            <div>
              <dt>Qualifications</dt>
              <dd>{profile.qualifications}</dd>
            </div>
            <div>
              <dt>Languages</dt>
              <dd>{profile.languages.join(", ")}</dd>
            </div>
          </dl>
        </header>
        <PatientBooking
          actor={actor}
          service={profile}
          slots={slots}
          wallets={walletAvailabilityFor(actor)}
          emailMode={emailModeFor(actor)}
        />
      </div>
    </PatientFrame>
  );
}
