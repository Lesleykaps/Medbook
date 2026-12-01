import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { PatientFrame } from "@/components/booking/patient-frame";
import { MovePatientVisit } from "@/components/booking/move-patient-visit";
import { requirePatientPage } from "@/lib/booking/session";
import { moveTimes } from "@/lib/booking/move-times";
import { visitsFor } from "@/lib/booking/store";
import { withinChangeWindow, changeTerms } from "@/lib/booking/change-policy";
import { visitTime } from "@/lib/booking/types";
export const metadata = {
  title: "Reschedule appointment | MedBook",
  robots: { index: false, follow: false },
};
export default async function Reschedule({
  params,
}: {
  params: Promise<{ reference: string }>;
}) {
  const { reference } = await params,
    base = "/appointments/" + encodeURIComponent(reference);
  const actor = await requirePatientPage(base + "/reschedule");
  const [v] = await visitsFor(actor, reference);
  if (!v) notFound();
  const now = new Date().toISOString();
  const canMove =
    v.patient_moves_enabled &&
    v.status === "confirmed" &&
    withinChangeWindow(v.starts_at, v.move_notice_minutes, now);
  const options=canMove?await moveTimes(actor,reference):[];
  return (
    <PatientFrame actor={actor} section="My appointments">
      <div className="portal-wrap portal-narrow">
        <Link className="portal-text" href={base}>
          <ArrowLeft size={16} aria-hidden="true" />
          Appointment details
        </Link>
        <header className="portal-heading">
          <h1>Reschedule appointment</h1>
          <p>
            {v.doctor} · {v.clinic}
          </p>
        </header>
        {canMove ? (
          <MovePatientVisit
            reference={reference}
            current={v.starts_at}
            revision={v.revision}
            options={options}
            fee={v.amount_cents}
          />
        ) : (
          <div className="portal-panel">
            <h2>Online rescheduling is unavailable</h2>
            <p>
              {visitTime(v.starts_at)} · {v.visit}
            </p>
            <p>
              {!v.patient_moves_enabled
                ? "Contact the clinic to change your appointment."
                : v.status === "confirmed"
                  ? changeTerms(v).move
                  : "Only an upcoming confirmed appointment can be moved."}
            </p>
            <Link href={base} className="portal-text">
              Return to appointment
            </Link>
          </div>
        )}
      </div>
    </PatientFrame>
  );
}
