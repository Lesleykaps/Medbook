import Link from "next/link";
import {
  ArrowRight,
  CalendarDays,
  CalendarClock,
  Clock3,
  MapPin,
  Search,
} from "lucide-react";
import { PatientFrame } from "@/components/booking/patient-frame";
import { VisitStatus } from "@/components/booking/visit-status";
import { BookingUpdatesRefresh } from "@/components/booking/visit-updates";
import { ActionLink } from "@/components/ui/foundations";
import { requirePatientPage } from "@/lib/booking/session";
import { visitsFor } from "@/lib/booking/store";
import {
  clinicDate,
  dayKey,
  timeLabel,
  money,
  paymentStatusLabels,
  noticeKindLabels,
} from "@/lib/booking/types";
import { isUpcomingVisit } from "@/lib/booking/patient-fields";
export const metadata = {
  title: "Patient overview | MedBook",
  robots: { index: false, follow: false },
};
export default async function PatientOverview() {
  const actor = await requirePatientPage("/patient"),
    visits = await visitsFor(actor),
    now = new Date().toISOString();
  const upcoming = visits.filter((v) => isUpcomingVisit(v, now)),
    [first, ...later] = upcoming;
  const updates = visits
    .flatMap((v) =>
      v.notices
        .filter((n) => n.channel === "in_app" && n.status === "delivered")
        .map((n) => ({ notice: n, ref: v.reference })),
    )
    .sort((a, b) => b.notice.updated_at.localeCompare(a.notice.updated_at))
    .slice(0, 3);
  const history = visits
    .filter((v) => !isUpcomingVisit(v, now))
    .reverse()
    .slice(0, 2);
  return (
    <PatientFrame actor={actor} section="Overview">
      <div className="portal-wrap">
        <BookingUpdatesRefresh visits={visits} />
        <header className="portal-heading">
          <p className="portal-context">{actor.name}</p>
          <h1>Your care overview</h1>
        </header>
        <div className="portal-columns">
          <div>
            {first ? (
              <section className="portal-next" aria-labelledby="next-title">
                <div className="portal-next-top">
                  <span>
                    <CalendarClock aria-hidden="true" size={20} />
                    {first.status === "pending_review" ? "Next appointment request" : "Next appointment"}
                  </span>
                  <VisitStatus value={first.status} />
                </div>
                <div className="portal-next-body">
                  <time className="portal-date" dateTime={first.starts_at}>
                    <span>
                      {clinicDate(first.starts_at, { month: "short" })}
                    </span>
                    <strong>
                      {clinicDate(first.starts_at, { day: "numeric" })}
                    </strong>
                    <span>
                      {clinicDate(first.starts_at, { weekday: "short" })}
                    </span>
                  </time>
                  <div>
                    <h2 id="next-title">{first.doctor}</h2>
                    <p>{first.visit}</p>
                    <p>
                      <MapPin aria-hidden="true" size={16} />
                      {first.clinic}, {first.city}
                    </p>
                  </div>
                </div>
                <div className="portal-next-facts">
                  <div>
                    <small>Appointment time</small>
                    <strong>{timeLabel(first.starts_at)} CAT</strong>
                  </div>
                  <div>
                    <small>{paymentStatusLabels[first.payment]}</small>
                    <strong>{money(first.amount_cents)}</strong>
                  </div>
                </div>
                <Link
                  className="portal-next-action"
                  href={"/appointments/" + first.reference}
                >
                  View appointment <ArrowRight size={17} aria-hidden="true" />
                </Link>
              </section>
            ) : (
              <section className="portal-empty">
                <CalendarDays aria-hidden="true" size={32} />
                <h2>No upcoming appointments</h2>
                <p>Choose a doctor and a time that works for you.</p>
                <ActionLink href="/doctors">Find a doctor</ActionLink>
              </section>
            )}
            {[
              { records: later, title: "Other upcoming visits" },
              { records: history, title: "Recent history" },
            ].map(({ records, title }) => {
              if (!records.length) return null;
              return (
                <section key={title} className="portal-section">
                  <h2>{title}</h2>
                  <ul className="portal-rows">
                    {records.slice(0, 3).map((v) => (
                      <li key={v.reference}>
                        <Link href={"/appointments/" + v.reference}>
                          <span>
                            <strong>{v.doctor}</strong>
                            <small>
                              {dayKey(v.starts_at)} · {timeLabel(v.starts_at)}{" "}
                              CAT
                            </small>
                          </span>
                          <VisitStatus value={v.status} />
                          <ArrowRight size={16} aria-hidden="true" />
                        </Link>
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
            <Link className="portal-text" href="/appointments">
              All my appointments <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </div>
          <aside className="portal-side">
            <section>
              <h2>Appointment updates</h2>
              {updates.length ? (
                <ul className="portal-updates">
                  {updates.map(({ notice: n, ref }) => (
                    <li key={n.id}>
                      <Clock3 size={16} aria-hidden="true" />
                      <Link href={"/appointments/" + ref}>
                        <strong>{noticeKindLabels[n.kind]}</strong>
                        <small>
                          {dayKey(n.updated_at)} · {timeLabel(n.updated_at)} CAT
                        </small>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p>Updates from your clinic will appear here.</p>
              )}
            </section>
            <section>
              <h2>Find care</h2>
              <Link href="/doctors" className="portal-text">
                <Search size={17} aria-hidden="true" />
                Find a doctor
              </Link>
              <Link href="/clinics" className="portal-text">
                Browse clinics <ArrowRight size={15} aria-hidden="true" />
              </Link>
            </section>
          </aside>
        </div>
      </div>
    </PatientFrame>
  );
}
