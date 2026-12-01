import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Clock3,
  MapPin,
} from "lucide-react";
import { Availability, Portrait } from "@/components/booking/discovery";
import { PatientFrame } from "@/components/booking/patient-frame";
import {
  timeLabel as clock,
  weekdays,
  type WeeklyPeriod,
} from "@/lib/booking/calendar";
import {
  reviewWindow,
  clinicDate,
  money,
  type Actor,
  type DirectoryProfile,
} from "@/lib/booking/types";
import type { ProfessionalCheck } from "@/lib/discovery/professional-check";

export function DoctorProfileView({
  actor,
  profile: p,
  hours = [],
  back,
  backLabel = "Back to results",
  book,
  clinicHref,
  review = false,
  registration,
}: {
  actor: Actor | null;
  profile: DirectoryProfile;
  hours?: WeeklyPeriod[];
  back: string;
  backLabel?: string;
  book: string;
  clinicHref: string;
  review?: boolean;
  registration?: ProfessionalCheck | null;
}) {
  const requested = p.booking_mode === "request";
  const action = p.next_open ? (
    <Link href={book} prefetch={false} className="dd-button dd-primary">
      {requested ? "Request appointment" : "Book appointment"}{" "}
      <ArrowRight size={17} aria-hidden="true" />
    </Link>
  ) : (
    <Link href={back} className="dd-button dd-secondary">
      Find another doctor <ArrowRight size={17} aria-hidden="true" />
    </Link>
  );
  return (
    <PatientFrame actor={actor} section="Find a doctor" review={review}>
      <article className="dd-page dd-profile-page">
        <header className="dd-profile-header">
          <div className="dd-wrap">
            <Link className="dd-back" href={back}>
              <ArrowLeft size={16} aria-hidden="true" /> {backLabel}
            </Link>
            <div className="dd-profile-identity">
              <Portrait p={p} sizes="(max-width: 599px) 86px, 144px" />
              <div>
                <p className="dd-speciality">{p.discipline}</p>
                <h1>{p.doctor}</h1>
                <p className="dd-location">
                  <MapPin size={17} aria-hidden="true" />{" "}
                  <span>
                    {p.clinic}, {p.city}
                  </span>
                </p>
              </div>
            </div>
          </div>
        </header>
        <div className="dd-wrap dd-profile-grid">
          <aside
            className="dd-book-panel"
            aria-labelledby="dd-book-panel-title"
          >
            <h2 id="dd-book-panel-title">
              {requested ? "Request a visit" : "Book a visit"}
            </h2>
            <p className="dd-service">{p.visit}</p>
            <p className="dd-duration">
              <Clock3 size={15} aria-hidden="true" /> {p.minutes} minutes
            </p>
            <dl className="dd-book-facts">
              <div>
                <dt>Consultation fee</dt>
                <dd className="dd-price">{money(p.fee_cents)}</dd>
              </div>
              <div>
                <dt>
                  <CalendarDays size={16} aria-hidden="true" /> Next available
                </dt>
                <dd className="dd-next">
                  <Availability p={p} />
                </dd>
                {p.next_open && (
                  <dd className="dd-zone">Central Africa Time (UTC+2)</dd>
                )}
              </div>
            </dl>
            <p className="dd-booking-policy">
              {requested
                ? "Practitioner review · up to " +
                  reviewWindow(p.request_hours ?? 24)
                : "Instant booking"}
            </p>
            <div className="dd-panel-action">{action}</div>
          </aside>
          <div className="dd-profile-details">
            {(p.biography || p.qualifications || p.languages.length > 0) && (
              <section className="dd-detail-section">
                <h2>About the doctor</h2>
                {p.biography && <p>{p.biography}</p>}
                <dl className="dd-detail-list">
                  {p.qualifications && (
                    <div>
                      <dt>Qualifications</dt>
                      <dd>{p.qualifications}</dd>
                    </div>
                  )}
                  {p.medical_aid?.length ? <div><dt>Practice-declared medical aid</dt><dd>{p.medical_aid.join(", ")}. Confirmed {p.aid_confirmed}. Check your cover with the practice before booking.</dd></div>:null}
                  {p.languages.length > 0 && (
                    <div>
                      <dt>Languages spoken</dt>
                      <dd>{p.languages.join(", ")}</dd>
                    </div>
                  )}
                </dl>
              </section>
            )}
            {registration && (
              <section
                className="dd-detail-section"
                aria-labelledby="profile-registration"
              >
                <h2 id="profile-registration">Professional registration</h2>
                {registration.fictional && (
                  <p>
                    This registration check uses a fictional rehearsal record.
                  </p>
                )}
                <dl className="dd-detail-list">
                  <div>
                    <dt>Scope reviewed</dt>
                    <dd>{registration.scope}</dd>
                  </div>
                  <div>
                    <dt>Registry checked</dt>
                    <dd>
                      <time dateTime={registration.checkedOn}>
                        {clinicDate(registration.checkedOn + "T12:00:00Z", {
                          day: "numeric",
                          month: "long",
                          year: "numeric",
                        })}
                      </time>
                    </dd>
                  </div>
                </dl>
              </section>
            )}
            <section className="dd-detail-section">
              <h2>Practice details</h2>
              <p className="dd-practice-name">
                <MapPin size={19} aria-hidden="true" />{" "}
                <Link className="listing-clinic" href={clinicHref}>
                  {p.clinic}
                </Link>
              </p>
              <p className="dd-practice-city">{p.city}, Zimbabwe</p>
              {hours.length > 0 && (
                <>
                  <h3>
                    Usual weekly hours <span>CAT</span>
                  </h3>
                  <dl className="dd-hours">
                    {weekdays.map((day, i) => {
                      const periods = hours.filter((h) => h.weekday === i + 1);
                      return periods.length ? (
                        <div key={day}>
                          <dt>{day}</dt>
                          <dd>
                            {periods
                              .map((h) => clock(h.start) + "–" + clock(h.end))
                              .join(", ")}
                          </dd>
                        </div>
                      ) : null;
                    })}
                  </dl>
                </>
              )}
            </section>
          </div>
        </div>
        <div className="dd-mobile-book">
          <div>
            <span>Consultation fee</span>
            <strong>{money(p.fee_cents)}</strong>
          </div>
          {action}
        </div>
      </article>
    </PatientFrame>
  );
}
