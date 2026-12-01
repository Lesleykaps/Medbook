import { ConsultationStatement } from "@/components/booking/consultation-statement";
import { ledgerEnabled } from "@/lib/practice/consultation-ledger";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CalendarPlus, ArrowLeft, Clock3 } from "lucide-react";
import { PatientFrame } from "@/components/booking/patient-frame";
import { AppointmentRecord } from "@/components/booking/patient";
import { BookingUpdatesRefresh } from "@/components/booking/visit-updates";
import { requirePatientPage } from "@/lib/booking/session";
import { visitsFor, repeatOffering } from "@/lib/booking/store";
import { changeHistory, preparationFor } from "@/lib/booking/patient-account";
import { isUpcomingVisit } from "@/lib/booking/patient-fields";
import { changeTerms } from "@/lib/booking/change-policy";
import { appointmentStatusLabels, visitTime } from "@/lib/booking/types";
import { walletAvailabilityFor } from "@/lib/payments/service";
import "../../patient-flow.css";
export const metadata = {
  title: "Appointment details | MedBook",
  robots: { index: false, follow: false },
};
export default async function AppointmentDetails({
  params,
}: {
  params: Promise<{ reference: string }>;
}) {
  const { reference } = await params,
    path = "/appointments/" + encodeURIComponent(reference);
  const actor = await requirePatientPage(path);
  const [visit] = await visitsFor(actor, reference);
  if (!visit) notFound();
  const [followupSlug,history,preparation] = await Promise.all([visit.status==="completed" ? repeatOffering(actor,reference) : null, changeHistory(actor,reference), preparationFor(actor,reference)]);
  const now = new Date().toISOString(),
    terms = changeTerms(visit);
  return (
    <PatientFrame actor={actor} section="My appointments">
      <div className="portal-wrap">
        <BookingUpdatesRefresh visits={[visit]} />
        <Link href="/appointments" className="portal-text">
          <ArrowLeft size={16} aria-hidden="true" />
          My appointments
        </Link>
        <header className="portal-heading">
          <h1>Appointment details</h1>
        </header>
        <div className="portal-columns">
          <div className="portal-card-stack">
            <AppointmentRecord
              visit={visit}
              upcoming={isUpcomingVisit(visit, now)}
              asOf={now}
              demo={actor.demo}
              wallets={walletAvailabilityFor(actor)}
              detail
            />
            {ledgerEnabled() && visit.payment_method==="clinic" && <ConsultationStatement actor={actor} reference={reference}/>}
            {history.length > 0 && (
              <section className="portal-panel">
                <h2>Visit history</h2>
                <ol className="portal-timeline">
                  {history.map((h, i) => (
                    <li key={i}>
                      <Clock3 aria-hidden="true" size={16} />
                      <div>
                        <strong>
                          {h.event === "rescheduled"
                            ? "Appointment rescheduled"
                            : appointmentStatusLabels[
                                h.event as keyof typeof appointmentStatusLabels
                              ]}
                        </strong>
                        <small>{visitTime(h.created_at)}</small>
                        {h.previous_time && (
                          <p>
                            From {visitTime(h.previous_time)} to{" "}
                            {visitTime(h.visit_time)}
                          </p>
                        )}
                      </div>
                    </li>
                  ))}
                </ol>
              </section>
            )}
          </div>
          <aside className="portal-side">
            <section>
              <h2>Visit information</h2>
              {followupSlug && <Link className="portal-text" href={"/doctors/"+encodeURIComponent(followupSlug)+"/book"}>Book a follow-up with this doctor</Link>}
              <h3>Location</h3>
              <p>
                {visit.clinic}, {visit.city}
              </p>
              {preparation && <><h3>Before your appointment</h3><p>{preparation.answer}</p><small>Confirmed by the practice · {preparation.confirmed}</small></>}
              <h3>Visit type</h3>
              <p>In person · {visit.minutes} minutes</p>
              {visit.status === "confirmed" && (
                <a className="portal-text" href={path + "/calendar"} download>
                  <CalendarPlus size={17} aria-hidden="true" />
                  Add to calendar
                </a>
              )}
            </section>
            <section>
              <h2>Change rules</h2>
              <p>
                {terms.move} {terms.cancel}
              </p>
              {!visit.patient_moves_enabled && (
                <p>
                  Contact the clinic to arrange a change while online
                  rescheduling is paused.
                </p>
              )}
              {!visit.terms_recorded && (
                <p className="portal-muted">
                  This appointment predates saved booking terms. Current change
                  options are shown here.
                </p>
              )}
            </section>
          </aside>
        </div>
      </div>
    </PatientFrame>
  );
}
