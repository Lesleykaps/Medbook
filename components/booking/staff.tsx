"use client";

import { useState, useTransition } from "react";
import { VisitStatus as Status } from "./visit-status";
import Link from "next/link";
import { RequestDecision } from "./request-decision";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Building2,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock3,
  FileText,
  LockKeyhole,
  Search,
  SlidersHorizontal,
  UnlockKeyhole,
} from "lucide-react";
import {
  acknowledgePayment,
  doctorMoveChoices,
  moveVisit,
  switchView,
  updateBooking,
} from "@/app/booking-actions";
import { PaymentRefresh } from "./payment-refresh";
import {
  BookingUpdatesRefresh,
  HoldNotice,
  VisitUpdates,
} from "./visit-updates";
import {
  clinicDate,
  dayKey,
  money,
  paymentMethodLabels,
  paymentStatusLabels,
  timeLabel,
  visitTime,
  type Slot,
  type Visit,
  type Workspace,
} from "@/lib/booking/types";

function Metric({ label, value }: { label: string; value: number | string }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

function MoveAppointment({
  visit,
  slots,
  onMoved,
}: {
  visit: Visit;
  slots: Slot[];
  onMoved: (slot: Slot) => void;
}) {
  const [target, setTarget] = useState("");
  const [message, setMessage] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  const [eligible, setEligible] = useState<string[] | null>(null);
  const source = slots.find((slot) => slot.id === visit.slot_id);
  if (visit.status !== "confirmed" || !source) return null;
  if (eligible === null)
    return (
      <div className="staff-move">
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            start(async () => {
              try {
                setEligible(await doctorMoveChoices(visit.reference));
              } catch {
                setMessage("Couldn’t load alternative times. Try again.");
              }
            })
          }
        >
          {pending ? "Loading times…" : "Reschedule visit"}
        </button>
        {message && <p role="status">{message}</p>}
      </div>
    );
  const eligibleIds = new Set(eligible);
  const options = slots.filter((slot) => eligibleIds.has(slot.id));
  return (
    <form
      className="staff-move"
      onSubmit={(event) => {
        event.preventDefault();
        const selected = options.find((slot) => slot.id === target);
        if (!selected) return;
        start(async () => {
          try {
            const result = await moveVisit(
              visit.reference,
              selected.id,
              visit.revision,
            );
            if (result.error) setMessage(result.error);
            else {
              setTarget("");
              setEligible(null);
              onMoved(selected);
            }
            router.refresh();
          } catch {
            setMessage(
              "Couldn’t confirm the move. Check the appointment before trying again.",
            );
          }
        });
      }}
    >
      <label>
        Reschedule visit
        <select
          value={options.some((slot) => slot.id === target) ? target : ""}
          onChange={(event) => {
            setTarget(event.target.value);
            setMessage("");
          }}
          disabled={pending || !options.length}
        >
          <option value="">
            {options.length ? "Choose a new time" : "No open times"}
          </option>
          {options.map((slot) => (
            <option key={slot.id} value={slot.id}>
              {visitTime(slot.starts_at)}
            </option>
          ))}
        </select>
      </label>
      <button
        type="submit"
        disabled={pending || !options.some((slot) => slot.id === target)}
      >
        {pending ? "Moving…" : "Move appointment"}
      </button>
      {message && <p role="status">{message}</p>}
    </form>
  );
}

function PaymentReviews({ visit }: { visit: Visit }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  return (
    <>
      {visit.reviews.map((review) => (
        <section key={review.id} className="staff-review">
          <h3>
            {review.reviewed_at ? "Payment reviewed" : "Payment needs review"}
          </h3>
          <p>
            {review.reason === "previous_attempt"
              ? "An earlier wallet attempt was paid."
              : "Payment arrived after the appointment was released."}
          </p>
          {review.provider_reference && (
            <p>Paynow reference {review.provider_reference}</p>
          )}
          {review.reviewed_at ? (
            <small>{visitTime(review.reviewed_at)}</small>
          ) : (
            <button
              disabled={pending}
              onClick={() =>
                start(async () => {
                  try {
                    const result = await acknowledgePayment(
                      visit.reference,
                      review.id,
                    );
                    setError(result.error ?? "");
                    router.refresh();
                  } catch {
                    setError("Couldn’t save the review.");
                  }
                })
              }
            >
              Mark reviewed
            </button>
          )}
        </section>
      ))}
      {error && <p role="alert">{error}</p>}
    </>
  );
}

function AppointmentDetail({
  visit,
  demo,
  role,
  slots,
  onMoved,
  missingReference,
}: {
  visit?: Visit;
  missingReference?: boolean;
  demo: boolean;
  role: "admin" | "doctor";
  slots?: Slot[];
  onMoved?: (slot: Slot) => void;
}) {
  const target = role === "admin" ? "doctor" : "admin";
  return (
    <aside
      id="appointment-details"
      tabIndex={-1}
      className="staff-detail"
      aria-labelledby="staff-detail-heading"
    >
      <header>
        <FileText size={17} aria-hidden="true" />
        <h2 id="staff-detail-heading">Appointment details</h2>
      </header>
      {visit ? (
        <>
          <div className="staff-detail-summary">
            <p className="staff-reference">{visit.reference}</p>
            <h3>{visit.patient}</h3>
            <p>{visit.visit}</p>
            <Status value={visit.status} />
          </div>
          <dl className="staff-detail-fields">
            <div>
              <dt>Doctor</dt>
              <dd>{visit.doctor}</dd>
            </div>
            <div>
              <dt>Clinic</dt>
              <dd>{visit.clinic}</dd>
            </div>
            <div>
              <dt>Date</dt>
              <dd>{dayKey(visit.starts_at)}</dd>
            </div>
            <div>
              <dt>Time</dt>
              <dd>
                {timeLabel(visit.starts_at)} CAT · {visit.minutes} min
              </dd>
            </div>
            {visit.booking_source && (
              <div>
                <dt>Booked through</dt>
                <dd>
                  {visit.booking_source === "phone"
                    ? "Phone"
                    : visit.booking_source === "walk_in"
                      ? "Walk-in"
                      : visit.booking_source === "online"
                        ? "Online via MedBook"
                        : "WhatsApp enquiry"}
                  {visit.entered_by ? " · " + visit.entered_by : ""}
                </dd>
              </div>
            )}
            {visit.contact_phone && (
              <div>
                <dt>Patient contact</dt>
                <dd>
                  <a href={"tel:" + visit.contact_phone}>
                    {visit.contact_phone}
                  </a>
                </dd>
              </div>
            )}
            {visit.contact_language && (
              <div>
                <dt>Contact language</dt>
                <dd>{visit.contact_language}</dd>
              </div>
            )}
          </dl>
          <HoldNotice visit={visit} />
          {visit.status === "pending_review" && visit.can_review && <RequestDecision key={visit.reference + visit.revision} visit={visit} />}
          <div className="staff-detail-payment">
            <div>
              <span>Consultation fee</span>
              <strong>{money(visit.amount_cents)}</strong>
            </div>
            <div>
              <span>{paymentMethodLabels[visit.payment_method]}</span>
              <Status value={visit.payment} />
            </div>
            {visit.payment_method !== "clinic" && (
              <p className="staff-payment-mode">
                {visit.payment_mode === "simulator"
                  ? "Local simulation"
                  : "Paynow test payment"}
              </p>
            )}
            {visit.payment === "pending" && (
              <PaymentRefresh
                key={visit.reference}
                reference={visit.reference}
              />
            )}
          </div>
          {role === "admin" && (
            <PaymentReviews key={visit.reference} visit={visit} />
          )}
          {role === "doctor" && slots && onMoved && (
            <MoveAppointment
              key={visit.reference + visit.revision}
              slots={slots}
              visit={visit}
              onMoved={onMoved}
            />
          )}
          <VisitUpdates visit={visit} staff />
          {demo && (
            <form action={switchView} className="staff-handoff">
              <input type="hidden" name="view" value={target} />
              <input type="hidden" name="reference" value={visit.reference} />
              <button>
                View in{" "}
                {target === "doctor" ? "doctor schedule" : "admin appointments"}
                <ArrowRight size={15} />
              </button>
            </form>
          )}
        </>
      ) : (
        <p className="staff-empty" role="status">
          {missingReference
            ? "This appointment is unavailable. Select an appointment from the list to view its details."
            : "Select a booked appointment to see its details."}
        </p>
      )}
    </aside>
  );
}

function replaceReference(reference: string) {
  const url = new URL(window.location.href);
  if (reference) url.searchParams.set("ref", reference);
  else url.searchParams.delete("ref");
  window.history.replaceState(window.history.state, "", url);
}

function openAppointment(reference: string, setRef: (value: string) => void) {
  setRef(reference);
  replaceReference(reference);
  if (window.matchMedia("(max-width: 840px)").matches) {
    document.getElementById("appointment-details")?.focus();
  }
}

const daysPerPage = 5;

export function DoctorSchedule({
  data,
  focus,
}: {
  data: Workspace;
  focus?: string;
}) {
  const { service, actor, visits, slots } = data;
  const router = useRouter();
  const today = dayKey(new Date().toISOString());
  const focused = visits.find((visit) => visit.reference === focus);
  const focusedDay = focused && dayKey(focused.starts_at);
  const listedSlotIds = new Set(slots.map((slot) => slot.id));
  const appointmentSlots = visits
    .filter(
      (v) =>
        !["expired", "cancelled", "declined", "request_expired"].includes(
          v.status,
        ) &&
        !listedSlotIds.has(v.slot_id) &&
        (dayKey(v.starts_at) === today || dayKey(v.starts_at) === focusedDay),
    )
    .map((v) => ({
      id: v.slot_id,
      visit_type_id: "",
      starts_at: v.starts_at,
      state: "booked" as const,
    }));
  const agendaSlots = [...slots, ...appointmentSlots].sort((a, b) =>
    a.starts_at.localeCompare(b.starts_at),
  );
  const dates = Array.from(
    new Set(agendaSlots.map((slot) => dayKey(slot.starts_at))),
  );
  if (focusedDay && !dates.includes(focusedDay)) dates.unshift(focusedDay);
  const [chosenDay, setDay] = useState(
    focusedDay || (dates.includes(today) ? today : dates[0]) || "",
  );
  const day = dates.includes(chosenDay) ? chosenDay : dates[0] || "";
  const [reference, setReference] = useState(focus || "");
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();
  const list = agendaSlots.filter((slot) => dayKey(slot.starts_at) === day);
  const dailyVisits = visits.filter((visit) => dayKey(visit.starts_at) === day);
  const booked = dailyVisits.filter((visit) =>
    [
      "confirmed",
      "awaiting_payment",
      "pending_review",
      "checked_in",
      "completed",
      "no_show",
    ].includes(visit.status),
  );
  const cancelled = dailyVisits.filter((visit) =>
    ["cancelled", "expired", "declined", "request_expired"].includes(
      visit.status,
    ),
  );
  const selected = reference
    ? dailyVisits.find((visit) => visit.reference === reference)
    : booked[0];
  const page = Math.max(0, Math.floor(dates.indexOf(day) / daysPerPage));
  const dayStart = page * daysPerPage;
  const daySlots = new Map(
    agendaSlots.map((slot) => [dayKey(slot.starts_at), slot.starts_at]),
  );
  if (focused && focusedDay) daySlots.set(focusedDay, focused.starts_at);
  const currentDate = daySlots.get(day);

  function selectDate(date: string) {
    setDay(date);
    setReference("");
    replaceReference("");
    setMessage("");
  }

  function toggle(id: string, blocked: boolean) {
    startTransition(async () => {
      try {
        const result = await updateBooking(blocked ? "open" : "block", id);
        setMessage(
          result.error ??
            (blocked
              ? "Time opened for booking."
              : "Time blocked for bookings."),
        );
        router.refresh();
      } catch {
        setMessage("Couldn’t save this change. Refresh to check availability.");
      }
    });
  }

  return (
    <>
      <header className="staff-pagehead">
        <BookingUpdatesRefresh visits={visits} monitor />
        <div>
          <h1>My schedule</h1>
          <p>
            <Building2 size={16} />
            {service.clinic} · {service.city}
          </p>
        </div>
        <dl className="staff-metrics">
          <Metric
            label="Confirmed visits"
            value={booked.filter((v) => v.status === "confirmed").length}
          />
          <Metric
            label="Open slots"
            value={list.filter((slot) => slot.state === "open").length}
          />
          <Metric label="Visit length" value={service.minutes + " min"} />
        </dl>
      </header>
      {!!data.pending_requests?.length && (
        <section className="request-queue" aria-labelledby="requests-heading">
          <h2 id="requests-heading">
            Requests to review <span>{data.pending_requests.length}</span>
          </h2>
          <ul>
            {data.pending_requests.map((r) => (
              <li key={r.reference}>
                <Link
                  href={
                    "/doctor/schedule?ref=" +
                    encodeURIComponent(r.reference) +
                    "#appointment-details"
                  }
                  prefetch={false}
                >
                  <strong>{r.patient}</strong>
                  <span>{visitTime(r.starts_at)}</span>
                  {r.request_deadline && (
                    <small>Review by {visitTime(r.request_deadline)}</small>
                  )}
                  <span className="sr-only">{r.reference}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      <div className="staff-workgrid">
        <section className="staff-panel" aria-labelledby="schedule-heading">
          <div className="staff-panel-head">
            <h2 id="schedule-heading">Clinic schedule</h2>
            <span className="staff-timezone">
              <Clock3 size={14} /> CAT
            </span>
          </div>
          {dates.length > 0 && (
            <div
              className="staff-dates"
              role="group"
              aria-label="Schedule dates"
            >
              <button
                className="staff-date-arrow"
                aria-label="Previous dates"
                disabled={page === 0}
                onClick={() => selectDate(dates[dayStart - daysPerPage])}
              >
                <ChevronLeft size={17} />
              </button>
              <div className="staff-date-options">
                {dates.slice(dayStart, dayStart + daysPerPage).map((key) => {
                  const date = daySlots.get(key)!;
                  return (
                    <button
                      key={key}
                      aria-label={key}
                      aria-pressed={day === key}
                      onClick={() => selectDate(key)}
                    >
                      <span>{clinicDate(date, { weekday: "short" })}</span>
                      <strong>
                        {clinicDate(date, { day: "numeric", month: "short" })}
                      </strong>
                    </button>
                  );
                })}
              </div>
              <button
                className="staff-date-arrow"
                aria-label="Next dates"
                disabled={dayStart + daysPerPage >= dates.length}
                onClick={() => selectDate(dates[dayStart + daysPerPage])}
              >
                <ChevronRight size={17} />
              </button>
            </div>
          )}
          {currentDate && (
            <h3 className="staff-daytitle">
              {clinicDate(currentDate, {
                weekday: "long",
                day: "numeric",
                month: "long",
                year: "numeric",
              })}
            </h3>
          )}
          <ul className="staff-agenda" aria-label="Time slots">
            {list.map((slot) => {
              const visit = booked.find((item) => item.slot_id === slot.id);
              return (
                <li
                  key={slot.id}
                  data-selected={Boolean(
                    visit && selected?.reference === visit.reference,
                  )}
                >
                  <time dateTime={slot.starts_at}>
                    {timeLabel(slot.starts_at)}
                  </time>
                  {visit ? (
                    <>
                      <button
                        className="staff-patient-link"
                        onClick={() =>
                          openAppointment(visit.reference, setReference)
                        }
                        aria-controls="appointment-details"
                        aria-pressed={selected?.reference === visit.reference}
                      >
                        <strong>{visit.patient}</strong>
                        <small>{visit.visit}</small>
                        {visit.payment_method !== "clinic" && (
                          <small>
                            {paymentMethodLabels[visit.payment_method]} ·{" "}
                            {paymentStatusLabels[visit.payment]} (test)
                          </small>
                        )}
                      </button>
                      <Status value={visit.status} />
                    </>
                  ) : (
                    <>
                      <span className="staff-slot-label">
                        {slot.state === "open"
                          ? "Available"
                          : slot.state === "blocked"
                            ? slot.toggleable === false
                              ? "Unavailable"
                              : "Blocked"
                            : "Booked"}
                      </span>
                      {slot.state !== "booked" && slot.toggleable !== false && (
                        <button
                          className="staff-slot-action"
                          disabled={pending}
                          aria-label={
                            (slot.state === "blocked" ? "Open " : "Block ") +
                            timeLabel(slot.starts_at)
                          }
                          onClick={() =>
                            toggle(slot.id, slot.state === "blocked")
                          }
                        >
                          {slot.state === "blocked" ? (
                            <UnlockKeyhole size={13} />
                          ) : (
                            <LockKeyhole size={13} />
                          )}
                          {slot.state === "blocked" ? "Open" : "Block"}
                        </button>
                      )}
                    </>
                  )}
                </li>
              );
            })}
          </ul>
          {!list.length && (
            <p className="staff-empty">No upcoming time slots for this day.</p>
          )}
          {cancelled.length > 0 && (
            <div className="staff-cancelled">
              <h3>Released appointments</h3>
              {cancelled.map((visit) => (
                <button
                  key={visit.reference}
                  onClick={() => openAppointment(visit.reference, setReference)}
                  aria-controls="appointment-details"
                  aria-pressed={selected?.reference === visit.reference}
                >
                  {timeLabel(visit.starts_at)} · {visit.patient}
                  <span>{visit.reference}</span>
                </button>
              ))}
            </div>
          )}
          <div role="status" className="staff-feedback">
            {message}
          </div>
        </section>
        <AppointmentDetail
          missingReference={Boolean(reference) && !selected}
          visit={selected}
          demo={actor.demo}
          role="doctor"
          slots={slots}
          onMoved={(slot) => {
            if (!selected) return;
            setDay(dayKey(slot.starts_at));
            setReference(selected.reference);
            replaceReference(selected.reference);
            setMessage(
              "Appointment moved to " + visitTime(slot.starts_at) + ".",
            );
          }}
        />
      </div>
    </>
  );
}

export function AdminAppointments({
  visits,
  focus,
  demo,
}: {
  visits: Visit[];
  focus?: string;
  demo: boolean;
}) {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [reference, setReference] = useState(focus || "");
  const query = search.toLowerCase().trim();
  const results = visits.filter(
    (visit) =>
      (status === "all" ||
        visit.status === status ||
        (status === "review" && visit.reviews.some((r) => !r.reviewed_at))) &&
      [visit.reference, visit.patient, visit.doctor].some((value) =>
        value.toLowerCase().includes(query),
      ),
  );
  const selected = reference
    ? results.find((visit) => visit.reference === reference)
    : results[0];

  return (
    <>
      <header className="staff-pagehead">
        <div>
          <h1>Appointments</h1>
          <BookingUpdatesRefresh visits={visits} monitor />
          <p>Bookings and clinic payments across your workspace.</p>
        </div>
        <dl className="staff-metrics">
          <Metric label="Total appointments" value={visits.length} />
          <Metric
            label="Need payment review"
            value={
              visits.filter((v) => v.reviews.some((r) => !r.reviewed_at)).length
            }
          />
          <Metric
            label="Confirmed"
            value={
              visits.filter((visit) => visit.status === "confirmed").length
            }
          />
          <Metric
            label="Due at clinic"
            value={money(
              visits.reduce(
                (sum, visit) =>
                  sum + (visit.payment === "due" ? visit.amount_cents : 0),
                0,
              ),
            )}
          />
        </dl>
      </header>
      <div className="staff-workgrid">
        <section className="staff-panel" aria-labelledby="register-heading">
          <div className="staff-panel-head">
            <h2 id="register-heading">Appointment register</h2>
            <span className="staff-count" aria-live="polite">
              {results.length} {results.length === 1 ? "visit" : "visits"}
            </span>
          </div>
          <div className="staff-filters">
            <label className="staff-filter-search">
              <Search size={17} />
              <input
                type="search"
                aria-label="Search appointments"
                placeholder="Search patient, doctor or reference"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setReference("");
                  replaceReference("");
                }}
              />
            </label>
            <label className="staff-filter-status">
              <SlidersHorizontal size={15} />
              <select
                aria-label="Filter by status"
                value={status}
                onChange={(e) => {
                  setStatus(e.target.value);
                  setReference("");
                  replaceReference("");
                }}
              >
                <option value="all">All statuses</option>
                <option value="review">Needs payment review</option>
                <option value="pending_review">Awaiting practitioner review</option>
                <option value="declined">Request declined</option>
                <option value="request_expired">Request expired</option>
                <option value="awaiting_payment">Awaiting payment</option>
                <option value="confirmed">Confirmed</option>
                <option value="checked_in">Checked in</option>
                <option value="completed">Completed</option>
                <option value="no_show">No-show</option>
                <option value="expired">Hold expired</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </label>
          </div>
          {results.length ? (
            <div className="staff-table-wrap">
              <table
                className="staff-register"
                aria-label="Appointment register"
              >
                <thead>
                  <tr>
                    <th scope="col">Patient</th>
                    <th scope="col" className="staff-doctor-col">
                      Doctor
                    </th>
                    <th scope="col">Date &amp; time</th>
                    <th scope="col">Visit / payment</th>
                  </tr>
                </thead>
                <tbody>
                  {results.map((visit) => (
                    <tr
                      key={visit.reference}
                      data-selected={visit.reference === selected?.reference}
                    >
                      <th scope="row">
                        <button
                          className="staff-patient-link"
                          aria-controls="appointment-details"
                          aria-pressed={visit.reference === selected?.reference}
                          onClick={() =>
                            openAppointment(visit.reference, setReference)
                          }
                        >
                          <strong>{visit.patient}</strong>
                          <small>{visit.reference}</small>
                        </button>
                      </th>
                      <td className="staff-doctor-col">{visit.doctor}</td>
                      <td>
                        <time dateTime={visit.starts_at}>
                          {dayKey(visit.starts_at)}
                        </time>
                        <small>{timeLabel(visit.starts_at)} CAT</small>
                      </td>
                      <td>
                        <Status value={visit.status} />
                        <small>
                          {paymentStatusLabels[visit.payment]}
                          {visit.payment_method !== "clinic" && " (test)"}
                        </small>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="staff-empty">
              {query || status !== "all"
                ? "No appointments match your search."
                : "No appointments have been booked yet."}
            </p>
          )}
        </section>
        <AppointmentDetail
          visit={selected}
          missingReference={Boolean(reference) && !selected}
          demo={demo}
          role="admin"
        />
      </div>
    </>
  );
}
