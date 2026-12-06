import Link from "next/link";
import { ArrowRight, CalendarPlus, Clock3, Inbox } from "lucide-react";
import { ActionLink, Button, StatusChip } from "@/components/ui/foundations";
import { BookingUpdatesRefresh } from "@/components/booking/visit-updates";
import { VisitStatus } from "@/components/booking/visit-status";
import { requireReception } from "@/lib/booking/session";
import { deskVisits, receptionServices } from "@/lib/booking/reception";
import { ReferenceLookup } from "./reference-lookup";
import { deskMessages } from "@/lib/booking/reception-messages";
import {
  localDay,
  validDay,
  type DeskVisit,
} from "@/lib/booking/reception-types";
import { clinicDate, timeLabel } from "@/lib/booking/types";
export const metadata = { title: "Daily queue | MedBook Pro" };
const groups = [
  { name: "Awaiting review", states: ["pending_review"] },
  { name: "Expected", states: ["confirmed", "awaiting_payment"] },
  { name: "Waiting", states: ["checked_in"] },
  {
    name: "Finished",
    states: ["completed", "cancelled", "no_show", "expired", "declined", "request_expired"],
  },
];
export default async function Queue({
  searchParams,
}: {
  searchParams: Promise<{ date?: string; doctor?: string }>;
}) {
  const [actor, q] = await Promise.all([requireReception(), searchParams]);
  const asOf = new Date();
  const today = localDay(asOf);
  const date = validDay(q.date ?? "") ? q.date! : today;
  const [visits, services, messages] = await Promise.all([
    deskVisits(actor, { date, doctor: q.doctor }),
    receptionServices(actor),
    deskMessages(actor),
  ]);
  const attention = messages.filter(
    (m) => m.status === "failed" && !m.handled,
  ).length;
  const buckets = groups.map((g) => ({
    ...g,
    visits: visits.filter((v) => g.states.includes(v.status)),
  }));
  return (
    <div className="desk-page">
      <BookingUpdatesRefresh visits={[]} monitor />
      <header className="desk-heading">
        <div>
          <p className="desk-context">
            {clinicDate(date + "T12:00:00Z", {
              weekday: "long",
              day: "numeric",
              month: "long",
              year: "numeric",
            })}
          </p>
          <h1>Daily queue</h1>
        </div>
        <ActionLink href="/reception/new" prefetch={false}>
          <CalendarPlus aria-hidden="true" size={19} />
          New appointment
        </ActionLink>
      </header>
      <ReferenceLookup />
      <div className="desk-counts">
        {buckets.map((g) => (
          <a
            href={"#" + g.name.toLowerCase().replaceAll(" ", "-")}
            key={g.name}
          >
            <span>{g.name}</span>
            <strong>{g.visits.length}</strong>
          </a>
        ))}
      </div>
      {attention > 0 && (
        <Link
          className="desk-alert"
          href="/reception/messages"
          prefetch={false}
        >
          <Inbox size={19} aria-hidden="true" />
          <span>
            {attention} {attention === 1 ? "message needs" : "messages need"}{" "}
            follow-up
          </span>
          <ArrowRight size={17} aria-hidden="true" />
        </Link>
      )}
      <form className="desk-filters" action="/reception">
        <label>
          Diary date
          <input type="date" name="date" defaultValue={date} required />
        </label>
        <label>
          Practitioner
          <select name="doctor" defaultValue={q.doctor ?? ""}>
            <option value="">All practitioners</option>
            {services.map((s) => (
              <option key={s.slug} value={s.slug}>
                {s.doctor}
              </option>
            ))}
          </select>
        </label>
        <Button type="submit" variant="secondary">
          Show queue
        </Button>
        {date !== today && (
          <Link href="/reception" prefetch={false}>
            Today
          </Link>
        )}
      </form>
      <div className="desk-ledger">
        {buckets.map((g) => (
          <section key={g.name} id={g.name.toLowerCase().replaceAll(" ", "-")}>
            <h2>
              <i aria-hidden="true" data-group={g.name} />
              {g.name}
              <span>{g.visits.length}</span>
            </h2>
            {g.visits.length ? (
              <ul>
                {g.visits.map((v) => (
                  <QueueRow
                    key={v.reference}
                    v={v}
                    today={today}
                    asOf={asOf.toISOString()}
                  />
                ))}
              </ul>
            ) : (
              <p className="desk-empty">
                {g.name === "Awaiting review"
                  ? "No requests awaiting practitioner review."
                  : g.name === "Expected"
                    ? "No patients expected for this selection."
                    : g.name === "Waiting"
                      ? "No patients have checked in."
                      : "No finished visits for this selection."}
              </p>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}
function QueueRow({
  v,
  today,
  asOf,
}: {
  v: DeskVisit;
  today: string;
  asOf: string;
}) {
  const late =
    v.day === today && v.status === "confirmed" && v.starts_at < asOf;
  return (
    <li>
      <Link
        href={"/reception/visits/" + v.reference}
        className="desk-row"
        prefetch={false}
      >
        <time dateTime={v.starts_at}>
          {timeLabel(v.starts_at)}
          <small>CAT</small>
        </time>
        <span>
          <strong>{v.patient}</strong>
          <small>
            {v.doctor} · {v.visit}
          </small>
          <small className="desk-row-reference">{v.reference}</small>
        </span>
        {late ? (
          <StatusChip tone="warning">
            <Clock3 size={12} aria-hidden="true" /> Late
          </StatusChip>
        ) : (
          <VisitStatus value={v.status} />
        )}
        <ArrowRight aria-hidden="true" size={17} />
      </Link>
    </li>
  );
}
