"use client";

import * as AlertDialog from "@radix-ui/react-alert-dialog";
import {
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock3,
  MapPin,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
  type FormEvent,
} from "react";
import { retryPayment, switchView, updateBooking } from "@/app/booking-actions";
import { PaymentRefresh } from "@/components/booking/payment-refresh";
import {
  BookingUpdatesRefresh,
  HoldNotice,
  VisitUpdates,
} from "./visit-updates";
import {
  clinicDate,
  appointmentStatusLabels,
  dayKey,
  money,
  paymentMethodLabels,
  paymentStatusLabels,
  testScenarioLabels,
  timeLabel,
  type Actor,
  type DoctorProfile,
  type EmailMode,
  type PaymentMethod,
  type Slot,
  type TestScenario,
  type Visit,
  type WalletAvailability,
} from "@/lib/booking/types";

const datesPerPage = 5;
const calendarRange = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Africa/Harare",
  day: "numeric",
  month: "short",
  year: "numeric",
});

const scenarios: TestScenario[] = [
  "success",
  "delayed",
  "cancelled",
  "insufficient",
];

function TestOutcome({
  value,
  onChange,
  disabled,
}: {
  value: TestScenario;
  onChange: (scenario: TestScenario) => void;
  disabled?: boolean;
}) {
  return (
    <label className="pf-test-outcome">
      <span>Test outcome</span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value as TestScenario)}
        disabled={disabled}
      >
        {scenarios.map((scenario) => (
          <option key={scenario} value={scenario}>
            {testScenarioLabels[scenario]}
          </option>
        ))}
      </select>
    </label>
  );
}

export function PatientBooking({
  actor,
  service,
  slots,
  wallets,
  emailMode,
}: {
  actor: Actor;
  service: DoctorProfile;
  slots: Slot[];
  wallets: WalletAvailability;
  emailMode: EmailMode | null;
}) {
  const days = useMemo(() => {
    const grouped = new Map<string, Slot[]>();
    for (const slot of slots) {
      const key = dayKey(slot.starts_at);
      const entry = grouped.get(key);
      if (entry) entry.push(slot);
      else grouped.set(key, [slot]);
    }
    return grouped;
  }, [slots]);
  const dates = [...days.keys()];
  const firstOpen = slots.find((slot) => slot.state === "open");
  const [chosenDay, setChosenDay] = useState(
    firstOpen ? dayKey(firstOpen.starts_at) : dates[0],
  );
  const [chosenId, setChosenId] = useState("");
  const methods: PaymentMethod[] = ["clinic"];
  if (service.currency === "USD") methods.push(...wallets.methods);
  const [selectedMethod, setMethod] = useState<PaymentMethod>("clinic");
  const method = methods.includes(selectedMethod) ? selectedMethod : "clinic";
  const [scenario, setScenario] = useState<TestScenario>("success");
  const [emailUpdates, setEmailUpdates] = useState(false);
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  useEffect(() => {
    function refreshTimes() {
      if (!document.hidden) router.refresh();
    }
    const timer = window.setInterval(refreshTimes, 60_000);
    document.addEventListener("visibilitychange", refreshTimes);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refreshTimes);
    };
  }, [router]);
  const day = days.has(chosenDay) ? chosenDay : dates[0];
  const visibleSlots = days.get(day) ?? [];
  const selection = visibleSlots.find(
    (slot) => slot.id === chosenId && slot.state === "open",
  );
  const pageStart =
    Math.floor(Math.max(0, dates.indexOf(day)) / datesPerPage) * datesPerPage;
  const visibleDates = dates.slice(pageStart, pageStart + datesPerPage);
  const hasTimes = visibleSlots.some((slot) => slot.state === "open");
  const rangeHeading = visibleDates.length
    ? calendarRange
        .formatRange(
          new Date(days.get(visibleDates[0])![0].starts_at),
          new Date(
            days.get(visibleDates[visibleDates.length - 1])![0].starts_at,
          ),
        )
        .replace(/\s+/gu, " ")
    : "";

  function chooseDay(value: string) {
    setChosenDay(value);
    setChosenId("");
    setError("");
  }

  function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selection || pending) return;
    start(async () => {
      setError("");
      try {
        const result = await updateBooking("book", selection.id, service.slug, {
          method,
          scenario,
          ...(emailUpdates && emailMode ? { email } : {}),
        });
        if (result.reference) {
          router.push(
            "/appointments?ref=" + encodeURIComponent(result.reference),
          );
          return;
        }
        setError(
          result.error ??
            "We couldn’t verify your booking. Check My appointments before trying again.",
        );
        router.refresh();
      } catch {
        setError(
          "We couldn’t verify your booking. Check My appointments before trying again.",
        );
      }
    });
  }

  return (
    <form id="booking" className="pf-booking" onSubmit={confirm}>
      <section className="pf-availability" aria-labelledby="booking-heading">
        <h2 id="booking-heading">Book an appointment</h2>
        <p className="pf-subtitle">
          {service.visit} <span aria-hidden="true">·</span> {service.minutes}{" "}
          minutes <span aria-hidden="true">·</span> {money(service.fee_cents)}
        </p>
        {dates.length > 0 ? (
          <>
            <fieldset className="pf-fieldset" disabled={pending}>
              <legend>Choose a date</legend>
              <div className="pf-calendar-nav">
                <span aria-live="polite">{rangeHeading}</span>
                {dates.length > datesPerPage && (
                  <div>
                    <button
                      type="button"
                      aria-label="Earlier dates"
                      disabled={pageStart === 0}
                      onClick={() => chooseDay(dates[pageStart - datesPerPage])}
                    >
                      <ChevronLeft size={17} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-label="Later dates"
                      disabled={pageStart + datesPerPage >= dates.length}
                      onClick={() => chooseDay(dates[pageStart + datesPerPage])}
                    >
                      <ChevronRight size={17} aria-hidden="true" />
                    </button>
                  </div>
                )}
              </div>
              <div className="pf-date-options">
                {visibleDates.map((key) => {
                  const date = days.get(key)![0].starts_at;
                  return (
                    <label key={key} className="pf-choice pf-date-option">
                      <input
                        type="radio"
                        name="date"
                        value={key}
                        checked={day === key}
                        onChange={() => chooseDay(key)}
                        aria-label={key}
                      />
                      <span>
                        <small>{clinicDate(date, { weekday: "short" })}</small>
                        <strong>{clinicDate(date, { day: "numeric" })}</strong>
                        <small>{clinicDate(date, { month: "short" })}</small>
                      </span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
            <fieldset
              className="pf-fieldset pf-time-fieldset"
              disabled={pending}
            >
              <legend>Choose a time</legend>
              <p className="pf-local-time">Central Africa Time (UTC+2)</p>
              <div className="pf-time-options">
                {visibleSlots.map((slot) => (
                  <label key={slot.id} className="pf-choice pf-time-option">
                    <input
                      type="radio"
                      name="time"
                      value={slot.id}
                      checked={selection?.id === slot.id}
                      disabled={slot.state !== "open"}
                      onChange={() => {
                        setChosenId(slot.id);
                        setError("");
                      }}
                    />
                    <span>{timeLabel(slot.starts_at)}</span>
                  </label>
                ))}
              </div>
              {!hasTimes && (
                <p className="pf-no-time" role="status">
                  All times on this date are unavailable. Choose another date.
                </p>
              )}
            </fieldset>
            <fieldset
              className="pf-fieldset pf-payment-methods"
              disabled={pending}
            >
              <legend>How would you like to pay?</legend>
              <div className="pf-method-options">
                {methods.map((option) => (
                  <label className="pf-method" key={option}>
                    <input
                      type="radio"
                      name="payment-method"
                      value={option}
                      checked={method === option}
                      onChange={() => {
                        setMethod(option);
                        setError("");
                      }}
                    />
                    <span>{paymentMethodLabels[option]}</span>
                  </label>
                ))}
              </div>
              {methods.length === 1 ? (
                <p className="pf-payment-note">
                  Wallet test payments are unavailable for this visit.
                </p>
              ) : method !== "clinic" ? (
                <div className="pf-wallet-test">
                  <p>
                    <strong>
                      {wallets.mode === "simulator"
                        ? "Local payment simulator"
                        : "Paynow test mode"}
                    </strong>
                    {wallets.mode === "simulator"
                      ? "MedBook simulates the wallet response here. No money moves."
                      : "MedBook sends a test number to Paynow for the outcome you select. No money moves."}
                  </p>
                  <TestOutcome value={scenario} onChange={setScenario} />
                  <p>We hold this time for up to 10 minutes while you pay.</p>
                </div>
              ) : (
                <p className="pf-payment-note">
                  Wallet payments are in test mode.
                </p>
              )}
            </fieldset>
            {emailMode && (
              <fieldset
                className="pf-fieldset pf-email-updates"
                disabled={pending}
              >
                <legend>Appointment updates</legend>
                <label>
                  <input
                    type="checkbox"
                    checked={emailUpdates}
                    onChange={(e) => setEmailUpdates(e.target.checked)}
                  />
                  Email my confirmation and reminder
                </label>
                {emailUpdates && (
                  <div>
                    <label>
                      Email address
                      <input
                        type="email"
                        autoComplete="email"
                        maxLength={254}
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                      />
                    </label>
                    {emailMode === "preview" && (
                      <small>
                        Email previews appear in My appointments.
                      </small>
                    )}
                    {emailMode === "resend-test" && (
                      <small>
                        The pilot inbox receives email. For other addresses, email previews appear in My appointments.
                      </small>
                    )}
                  </div>
                )}
              </fieldset>
            )}
          </>
        ) : (
          <div className="pf-no-times">
            <p>This doctor has no published appointment times.</p>
            <Link className="pf-text-link" href="/doctors">
              Find another doctor <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </div>
        )}
      </section>
      <aside className="pf-summary" aria-labelledby="summary-heading">
        <h2 id="summary-heading">Booking summary</h2>
        <p className="pf-summary-doctor">{service.doctor}</p>
        <dl className="pf-summary-list">
          <div>
            <dt>Patient</dt>
            <dd>{actor.name}</dd>
          </div>
          <div>
            <dt>Clinic</dt>
            <dd>{service.clinic}</dd>
          </div>
          <div>
            <dt>Date</dt>
            <dd>{day || "No dates available"}</dd>
          </div>
          <div>
            <dt>Time</dt>
            <dd aria-live="polite">
              {selection
                ? timeLabel(selection.starts_at) + " CAT"
                : "Select a time"}
            </dd>
          </div>
        </dl>
        <div className="pf-fee">
          <div>
            <p>Consultation fee</p>
            <small>
              {method === "clinic"
                ? "Pay at the clinic"
                : paymentMethodLabels[method] + " test payment"}
            </small>
          </div>
          <strong>{money(service.fee_cents)}</strong>
        </div>
        <button
          className="pf-primary"
          type="submit"
          disabled={!selection || pending}
        >
          {pending
            ? "Booking…"
            : method === "clinic"
              ? "Confirm appointment"
              : "Book with test payment"}
          <ArrowRight size={17} aria-hidden="true" />
        </button>
        {error && (
          <p role="alert" className="pf-error">
            {error} <Link href="/appointments">My appointments</Link>
          </p>
        )}
      </aside>
    </form>
  );
}

function CancelVisit({ visit }: { visit: Visit }) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();

  function cancel() {
    start(async () => {
      setError("");
      try {
        const result = await updateBooking("cancel", visit.reference);
        if (result.error) setError(result.error);
        else setOpen(false);
        router.refresh();
      } catch {
        setError(
          "We couldn’t update the appointment. Refresh and check its status.",
        );
      }
    });
  }

  return (
    <AlertDialog.Root
      open={open}
      onOpenChange={(value) => {
        if (!pending) {
          setOpen(value);
          setError("");
        }
      }}
    >
      <AlertDialog.Trigger asChild>
        <button ref={triggerRef} type="button" className="pf-cancel-link">
          Cancel appointment
        </button>
      </AlertDialog.Trigger>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="pf-overlay" />
        <AlertDialog.Content
          className="pf-dialog"
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            requestAnimationFrame(() => {
              const target =
                triggerRef.current ??
                document.getElementById("visit-" + visit.reference);
              target?.focus();
            });
          }}
        >
          <AlertDialog.Title>Cancel this appointment?</AlertDialog.Title>
          <AlertDialog.Description>
            Your {timeLabel(visit.starts_at)} visit with {visit.doctor} on{" "}
            {dayKey(visit.starts_at)} will be cancelled. The time will be
            available for another patient to book.
            {visit.payment === "paid" &&
              " Your test payment will stay marked as paid. A refund requires a separate payment update."}
            {visit.payment === "pending" &&
              " Your pending test payment can still complete after cancellation. You can check its final status in appointment history."}
          </AlertDialog.Description>
          {error && (
            <p role="alert" className="pf-error">
              {error}
            </p>
          )}
          <div className="pf-dialog-actions">
            <AlertDialog.Cancel asChild>
              <button type="button" className="pf-secondary" disabled={pending}>
                Keep visit
              </button>
            </AlertDialog.Cancel>
            <AlertDialog.Action asChild>
              <button
                type="button"
                className="pf-destructive"
                disabled={pending}
                onClick={(event) => {
                  event.preventDefault();
                  cancel();
                }}
              >
                {pending ? "Cancelling…" : "Confirm cancellation"}
              </button>
            </AlertDialog.Action>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}

function RetryWalletPayment({
  reference,
  attempt,
}: {
  reference: string;
  attempt: string;
}) {
  const [scenario, setScenario] = useState<TestScenario>("success");
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const router = useRouter();

  function retry(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    start(async () => {
      setError("");
      try {
        const result = await retryPayment(reference, scenario, attempt);
        if (result.error) setError(result.error);
      } catch {
        setError(
          "We couldn’t confirm the retry. Refresh this page to check the payment.",
        );
      }
      router.refresh();
    });
  }

  return (
    <form className="pf-retry" onSubmit={retry}>
      <p>The payment failed. You can try again on this booking.</p>
      <div>
        <TestOutcome
          value={scenario}
          onChange={setScenario}
          disabled={pending}
        />
        <button type="submit" className="pf-secondary" disabled={pending}>
          {pending ? "Retrying…" : "Retry test payment"}
        </button>
      </div>
      {error && (
        <p className="pf-error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}

function AppointmentRecord({
  visit,
  demo,
  upcoming,
  wallets,
}: {
  visit: Visit;
  demo: boolean;
  upcoming: boolean;
  wallets: WalletAvailability;
}) {
  const wallet = visit.payment_method !== "clinic";
  const canRetry =
    visit.payment_method !== "clinic" &&
    wallets.mode === visit.payment_mode &&
    wallets.methods.includes(visit.payment_method);
  return (
    <article className="pf-record" aria-labelledby={"visit-" + visit.reference}>
      <div className="pf-record-body">
        <time className="pf-date-stamp" dateTime={visit.starts_at}>
          <span>{clinicDate(visit.starts_at, { month: "short" })}</span>
          <strong>{clinicDate(visit.starts_at, { day: "2-digit" })}</strong>
          <small>{clinicDate(visit.starts_at, { year: "numeric" })}</small>
        </time>
        <div className="pf-record-detail">
          <div className="pf-record-top">
            <span className={"pf-status " + visit.status}>
              {appointmentStatusLabels[visit.status]}
            </span>
            <span className="pf-reference">Ref. {visit.reference}</span>
          </div>
          <h3 id={"visit-" + visit.reference} tabIndex={-1}>
            {visit.doctor}
          </h3>
          <p className="pf-record-type">{visit.visit}</p>
          <p className="pf-record-meta">
            <span>
              <Clock3 size={15} aria-hidden="true" />
              {timeLabel(visit.starts_at)} CAT · {visit.minutes} minutes
            </span>
            <span>
              <MapPin size={15} aria-hidden="true" />
              {visit.clinic}
            </span>
          </p>
        </div>
        <div className="pf-record-fee">
          <small>
            {visit.payment === "void" ? "Original fee" : "Consultation fee"}
          </small>
          <strong>{money(visit.amount_cents)}</strong>
          {wallet && (
            <span>
              {paymentMethodLabels[visit.payment_method]} ·{" "}
              {visit.payment_mode === "simulator"
                ? "Local simulator"
                : "Paynow test"}
            </span>
          )}
          <span
            className={"pf-payment-state pf-payment-" + visit.payment}
            aria-live="polite"
          >
            {paymentStatusLabels[visit.payment]}
          </span>
        </div>
      </div>
      <HoldNotice visit={visit} />
      {visit.reviews.some((review) => !review.reviewed_at) && (
        <p className="visit-hold">
          The clinic is reviewing a payment received for this booking.
        </p>
      )}
      {wallet && visit.payment === "pending" && (
        <div className="pf-payment-followup">
          <PaymentRefresh reference={visit.reference} />
        </div>
      )}
      {wallet && visit.payment === "failed" && upcoming && (
        <div className="pf-payment-followup">
          {canRetry && visit.payment_attempt ? (
            <RetryWalletPayment
              key={visit.payment_attempt}
              reference={visit.reference}
              attempt={visit.payment_attempt}
            />
          ) : (
            <p>
              {paymentMethodLabels[visit.payment_method]} is currently
              unavailable for retry.
            </p>
          )}
        </div>
      )}
      <VisitUpdates visit={visit} />
      {(upcoming || demo) && (
        <div className="pf-record-utilities">
          {demo && (
            <div className="pf-handoff">
              <span>Preview this booking</span>
              {(["doctor", "admin"] as const).map((role) => (
                <form key={role} action={switchView}>
                  <input type="hidden" name="view" value={role} />
                  <input
                    type="hidden"
                    name="reference"
                    value={visit.reference}
                  />
                  <button className="pf-text-link" type="submit">
                    {role === "doctor"
                      ? "Doctor schedule"
                      : "Admin appointments"}{" "}
                    <ArrowUpRight size={14} aria-hidden="true" />
                  </button>
                </form>
              ))}
            </div>
          )}
          {upcoming && <CancelVisit visit={visit} />}
        </div>
      )}
    </article>
  );
}

export function PatientVisits({
  visits,
  focus,
  demo,
  asOf,
  wallets,
}: {
  visits: Visit[];
  focus?: string;
  demo: boolean;
  asOf: string;
  wallets: WalletAvailability;
}) {
  const isUpcoming = (visit: Visit) =>
    (visit.status === "confirmed" || visit.status === "awaiting_payment") &&
    visit.starts_at > asOf;
  const selected = visits.find((visit) => visit.reference === focus);
  const upcoming = visits.filter(isUpcoming);
  if (selected && isUpcoming(selected))
    upcoming.sort(
      (a, b) => Number(b.reference === focus) - Number(a.reference === focus),
    );
  const history = visits.filter((visit) => !isUpcoming(visit)).reverse();

  return (
    <div className="pf-visits-list">
      <BookingUpdatesRefresh visits={visits} />
      {selected && (
        <div className="pf-confirmation" role="status">
          {selected.status === "confirmed" ? (
            <Check size={22} aria-hidden="true" />
          ) : (
            <Clock3 size={22} aria-hidden="true" />
          )}
          <div>
            <strong>
              {selected.status === "confirmed"
                ? "Appointment confirmed"
                : appointmentStatusLabels[selected.status]}
            </strong>
            <p>
              Booking reference <b>{selected.reference}</b>.{" "}
              {selected.payment === "due"
                ? "Pay at the clinic when you arrive."
                : paymentMethodLabels[selected.payment_method] +
                  " test payment · " +
                  paymentStatusLabels[selected.payment] +
                  "."}
            </p>
          </div>
        </div>
      )}
      {!visits.length && (
        <div className="pf-empty">
          <CalendarDays size={31} strokeWidth={1.5} aria-hidden="true" />
          <h2>No appointments yet</h2>
          <p>Choose a doctor and an available time to book your first visit.</p>
          <Link className="pf-primary" href="/doctors">
            Find a doctor <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </div>
      )}
      {[
        { title: "Upcoming visits", records: upcoming, upcoming: true },
        { title: "Appointment history", records: history, upcoming: false },
      ]
        .filter((group) => group.records.length > 0)
        .map((group) => (
          <section key={group.title} className="pf-visit-group">
            <h2>
              {group.title} <span>{group.records.length}</span>
            </h2>
            {group.records.map((visit) => (
              <AppointmentRecord
                key={visit.reference}
                visit={visit}
                demo={demo}
                upcoming={group.upcoming}
                wallets={wallets}
              />
            ))}
          </section>
        ))}
    </div>
  );
}
