import Link from "next/link";
import { headers } from "next/headers";
import { Fragment } from "react";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Download,
  Printer,
} from "lucide-react";
import { requirePractice } from "@/lib/booking/session";
import { localDay } from "@/lib/booking/reception-types";
import { BookingError } from "@/lib/booking/operations";
import {
  appointmentStatusLabels,
  timeLabel,
  type Actor,
} from "@/lib/booking/types";
import {
  practiceDiary,
  daysIn,
  plusDays,
  calendarViews,
  type DiaryQuery,
  type DiaryEvent,
} from "@/lib/practice/diary";
import { Notice } from "@/components/ui/foundations";
import { directoryMode } from "@/lib/discovery/context";
import { bookingShareOrigin, publicBookingLinks } from "@/lib/discovery/booking-links";
import { practiceBookingLinks } from "@/lib/practice/booking-links";

export const metadata = { title: "Practice calendar | MedBook Pro" };
const dateText = (day: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Harare",
    ...options,
  }).format(new Date(day + "T12:00:00Z"));
const fullDate = (d: string) =>
  dateText(d, {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
const viewNames = {
  day: "Day",
  week: "Week",
  month: "Month",
  agenda: "Agenda",
};
function DiaryEntry({
  e,
  role,
  compact,
}: {
  e: DiaryEvent;
  role: Actor["role"];
  compact?: boolean;
}) {
  const status =
    appointmentStatusLabels[e.status as keyof typeof appointmentStatusLabels] ??
    e.status;
  const child = (
    <>
      <time dateTime={e.at}>{e.time}</time>
      <div>
        <strong>{e.patient ?? e.service}</strong>
        <small>{e.doctor}</small>
        {!compact && (
          <small>
            {e.reference ? e.service + " · " : ""}
            {e.minutes} min
          </small>
        )}
      </div>
      {e.reference && (
        <span className={compact ? "" : "practice-pill"}>{status}</span>
      )}
    </>
  );
  const base = {
    className: compact ? "practice-event" : "practice-row",
    "data-kind": e.kind,
  };
  if (!e.reference) return <div {...base}>{child}</div>;
  const to =
    role === "receptionist"
      ? "/reception/visits/" + e.reference
      : (role === "doctor" ? "/doctor/schedule" : "/admin/appointments") +
        "?ref=" +
        e.reference;
  return (
    <Link
      {...base}
      prefetch={false}
      href={to}
      aria-label={[e.time, e.patient, e.reference, status].join(", ")}
    >
      {child}
    </Link>
  );
}
function DiaryEntries({
  events,
  role,
  now,
  compact,
}: {
  events: DiaryEvent[];
  role: Actor["role"];
  now?: Date;
  compact?: boolean;
}) {
  const next = now
    ? events.findIndex((event) => Date.parse(event.at) >= now.getTime())
    : -1;
  const marker = now && (
    <span className="practice-now">
      Now <time dateTime={now.toISOString()}>{timeLabel(now.toISOString())}</time>
    </span>
  );
  return (
    <>
      {events.map((event, index) => (
        <Fragment key={event.reference ?? index}>
          {index === next && marker}
          <DiaryEntry e={event} role={role} compact={compact} />
        </Fragment>
      ))}
      {next < 0 && marker}
    </>
  );
}
export default async function CalendarPage({
  searchParams,
}: {
  searchParams: Promise<DiaryQuery>;
}) {
  const q = await searchParams;
  const actor = await requirePractice("/practice/calendar", false, q);
  let data;
  try {
    data = await practiceDiary(actor, q);
  } catch (e) {
    if (!(e instanceof BookingError)) throw e;
    return (
      <div className="practice-page">
        <h1>Practice calendar</h1>
        <Notice tone="warning">{e.message}</Notice>
        <Link href="/practice/calendar">Open my calendar</Link>
      </div>
    );
  }
  const { branch, branches, view, day, events, offerings, person, period } =
    data;
  const mode = await directoryMode();
  const origin = bookingShareOrigin(mode, (await headers()).get("host"));
  const shareable = origin ? await practiceBookingLinks(actor, branch.id, person, mode) : [];
  const people = [
    ...new Map(offerings.map((o) => [o.person, o.name])).entries(),
  ];
  const now = new Date(),
    today = localDay(now),
    days = daysIn(period.from, period.to);
  const perDay = new Map<string, DiaryEvent[]>();
  for (const event of events) {
    const list = perDay.get(event.day) ?? [];
    list.push(event);
    perDay.set(event.day, list);
  }
  const href = (date: string, v: string = view) =>
    "/practice/calendar?" +
    new URLSearchParams({
      branch: branch.id,
      date,
      view: v,
      ...(person ? { doctor: person } : {}),
    });
  const grid = view === "week" || view === "month";
  const heading =
    view === "month"
      ? dateText(day, { month: "long", year: "numeric" })
      : view === "day"
        ? fullDate(day)
        : dateText(period.from, { day: "numeric", month: "short" }) +
          " – " +
          dateText(plusDays(period.to, -1), {
            day: "numeric",
            month: "short",
            year: "numeric",
          });
  const prefix =
    view === "month"
      ? (new Date(period.from + "T12:00Z").getUTCDay() + 6) % 7
      : 0;
  const appointmentCount = events.filter((e) => e.reference).length;
  const displayedDays =
    view === "day" ? days : days.filter((d) => perDay.has(d) || d === today);
  return (
    <div className="practice-page practice-runtime-diary">
      <p className="practice-print-instead">
        Open Print day in MedBook to print the authorized daily diary.
      </p>
      <header className="practice-heading">
        <div>
          <p className="practice-eyebrow">
            <CalendarDays size={17} aria-hidden="true" />
            {branch.name}
          </p>
          <h1>Practice calendar</h1>
          <p>
            <Clock3 size={15} aria-hidden="true" /> Harare time (CAT)
          </p>
        </div>
        <div className="practice-heading-actions">
          {actor.role === "receptionist" && (
            <Link className="practice-control" href="/reception/new">
              New appointment
            </Link>
          )}
          {(["print", "csv"] as const).map((format) => (
            <form
              action="/practice/calendar/export"
              key={format}
              method="post"
              target={format === "print" ? "_blank" : undefined}
            >
              <input type="hidden" name="branch" value={branch.id} />
              <input type="hidden" name="date" value={day} />
              <input type="hidden" name="doctor" value={person} />
              <input type="hidden" name="format" value={format} />
              <button type="submit" title={fullDate(day)}>
                {format === "print" ? (
                  <Printer size={16} />
                ) : (
                  <Download size={16} />
                )}{" "}
                {format === "print" ? "Print day" : "Export day"}
              </button>
            </form>
          ))}
        </div>
      </header>
      <div className="practice-toolbar">
        {branches.length > 1 && (
          <form className="practice-filters" action="/practice/calendar">
            <input type="hidden" name="date" value={day} />
            <input type="hidden" name="view" value={view} />
            <label>
              Branch
              <select name="branch" defaultValue={branch.id}>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </label>
            <button>Switch branch</button>
          </form>
        )}
        <form className="practice-filters" action="/practice/calendar">
          <input type="hidden" name="branch" value={branch.id} />
          <input type="hidden" name="view" value={view} />
          <label>
            Diary date
            <input name="date" type="date" required defaultValue={day} />
          </label>
          <label>
            Practitioner
            <select name="doctor" defaultValue={person}>
              <option value="">
                {actor.role === "doctor"
                  ? "My appointments"
                  : "All practitioners"}
              </option>
              {people.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <button>Show calendar</button>
        </form>
      </div>
      <div className="practice-toolbar">
        <div className="practice-period">
          <Link
            aria-label="Previous period"
            href={href(period.previous)}
            prefetch={false}
          >
            <ChevronLeft size={18} />
          </Link>
          <Link href={href(today)} prefetch={false}>
            Today
          </Link>
          <Link
            aria-label="Next period"
            href={href(period.next)}
            prefetch={false}
          >
            <ChevronRight size={18} />
          </Link>
        </div>
        <nav className="practice-segments" aria-label="Calendar view">
          {calendarViews.map((v) => (
            <Link
              key={v}
              href={href(day, v)}
              prefetch={false}
              aria-current={view === v ? "page" : undefined}
            >
              {viewNames[v]}
            </Link>
          ))}
        </nav>
      </div>
      <section className="practice-calendar">
        <header>
          <h2>{heading}</h2>
          <small>
            {appointmentCount}{" "}
            {appointmentCount === 1 ? "appointment" : "appointments"}
          </small>
        </header>
        {grid && (
          <>
            <div className="practice-weekdays" aria-hidden="true">
              {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
                <span key={d}>{d}</span>
              ))}
            </div>
            <div className={"practice-" + view}>
              {Array.from({ length: prefix }, (_, i) => (
                <div
                  key={i}
                  className="practice-cell"
                  data-outside="true"
                  aria-hidden="true"
                />
              ))}
              {days.map((d) => (
                <div key={d} className="practice-cell" data-today={d === today}>
                  <Link
                    aria-label={"Day view for " + fullDate(d)}
                    href={href(d, "day")}
                    prefetch={false}
                  >
                    {dateText(
                      d,
                      view === "month"
                        ? { day: "numeric" }
                        : { day: "numeric", month: "short" },
                    )}
                  </Link>
                  <DiaryEntries
                    events={(perDay.get(d) ?? []).slice(0, view === "month" ? 2 : 6)}
                    role={actor.role}
                    now={d === today ? now : undefined}
                    compact
                  />
                  {(perDay.get(d)?.length ?? 0) >
                    (view === "month" ? 2 : 6) && (
                    <Link href={href(d, "day")} prefetch={false}>
                      View all {perDay.get(d)!.length}
                    </Link>
                  )}
                </div>
              ))}
            </div>
          </>
        )}
        <div className={grid ? "practice-mobile-agenda" : "practice-agenda"}>
          {displayedDays.map((d) => (
            <section key={d} className="practice-day">
              {view !== "day" && <header><h3>{fullDate(d)}</h3></header>}
              <DiaryEntries
                events={perDay.get(d) ?? []}
                role={actor.role}
                now={d === today ? now : undefined}
              />
              {!perDay.has(d) && (
                <p className="practice-empty">No diary entries for this day.</p>
              )}
            </section>
          ))}
          {!displayedDays.length && (
            <p className="practice-empty">No diary entries in this period.</p>
          )}
        </div>
      </section>
      {origin && shareable.length > 0 && (
        <details className="practice-panel practice-booking-links">
          <summary>Share booking links</summary>
          <p>Copy a booking link or print its QR code for patients.</p>
          <ul className="practice-list">
            {shareable.map((entry) => {
              const link = publicBookingLinks(origin, entry.clinic_key, entry.slug);
              return (
                <li className="practice-row" key={entry.slug}>
                  <label>
                    {entry.doctor} · {entry.service}
                    <input readOnly value={link.booking} aria-label={"Booking link for " + entry.doctor + ", " + entry.service} />
                  </label>
                  {link.download && (
                    <a className="practice-control" href={link.download} download
                      aria-label={"Download booking QR code for " + entry.doctor + ", " + entry.service}>Download QR code</a>
                  )}
                </li>
              );
            })}
          </ul>
        </details>
      )}
    </div>
  );
}
