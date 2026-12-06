"use client";

import { PendingIndicator } from "@/components/ui/foundations";

import { ArrowRight, ChevronLeft, ChevronRight, Clock3 } from "lucide-react";
import Link from "next/link";
import { unstable_rethrow, useRouter } from "next/navigation";
import {
  Suspense,
  use,
  useEffect,
  useRef,
  useState,
  useTransition,
  type FormEvent,
} from "react";
import { confirmAppointment } from "@/app/booking-actions";
import {
  changeTerms,
  policyKey,
  type ChangePolicy,
} from "@/lib/booking/change-policy";
import type { CheckoutDay, CheckoutSlot } from "@/lib/booking/checkout-calendar";
import {
  bookingPolicyKey,
  reviewWindow,
  clinicDate,
  money,
  paymentMethodLabels,
  timeLabel,
  type CheckoutService,
  type EmailMode,
  type PaymentMethod,
  type TestScenario,
  type WalletAvailability,
} from "@/lib/booking/types";
import { TestOutcome } from "./wallet-test-outcome";
import { CheckoutHeading, CheckoutServiceSummary } from "./checkout-heading";

const datesPerPage = 5;
const calendarFormat = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Harare", ...options });
const shortWeekday = calendarFormat({ weekday: "short" });
const spokenDate = calendarFormat({ weekday: "long", day: "numeric", month: "long", year: "numeric" });
const dayOfMonth = calendarFormat({ day: "numeric" });
const shortMonth = calendarFormat({ month: "short" });
const calendarRange = calendarFormat({
  day: "numeric",
  month: "short",
  year: "numeric",
});

type CheckoutProps = {
  patientName: string;
  preferredSlot?: string;
  service: CheckoutService;
  days: Promise<CheckoutDay[]>;
  wallets: WalletAvailability;
  emailMode: EmailMode | null;
  resultsHref: string;
  policy: ChangePolicy;
  savedEmail: string | null;
  defaultEmail: boolean;
  verifiedOnly: boolean;
};

export function PatientBooking(props: CheckoutProps) {
  const [reviewFee, setReviewFee] = useState<number | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const focusStep = useRef(false);
  const reviewing = reviewFee !== null;
  const { service } = props;
  const requested = service.booking_mode === "request";
  useEffect(() => {
    if (focusStep.current) {
      heading.current?.focus();
      focusStep.current = false;
    }
  }, [reviewing]);
  function changeStep(fee: number | null) {
    focusStep.current = true;
    setReviewFee(fee);
  }
  return (
    <>
      <CheckoutHeading service={service} reviewing={reviewing} headingRef={heading} />
      {requested && (
        <div className="request-checkout-note">
          <Clock3 size={21} aria-hidden="true" />
          <div>
            <strong>Practitioner approval required</strong>
            <p>
              When you send a request, we’ll hold the time for up to{" "}
              {reviewWindow(service.request_hours ?? 24)}, or until the visit
              starts. Check My appointments for the decision before travelling.
            </p>
          </div>
        </div>
      )}
      <Suspense fallback={
        <div className="dd-checkout-grid dd-loading-booking">
          <section className="dd-book-fields" aria-label="Appointment details">
            <CheckoutServiceSummary service={service} />
            <p role="status">Getting available times…</p>
          </section>
        </div>
      }>
        <BookingFields {...props} reviewFee={reviewFee} changeStep={changeStep} />
      </Suspense>
    </>
  );
}

function BookingFields({
  patientName,
  preferredSlot,
  service,
  days: pendingDays,
  reviewFee,
  changeStep,
  wallets,
  emailMode,
  resultsHref,
  policy,
  savedEmail,
  defaultEmail,
  verifiedOnly,
}: CheckoutProps & {
  reviewFee: number | null;
  changeStep: (fee: number | null) => void;
}) {
  const days = use(pendingDays);
  const openingDay = preferredSlot && days.find(day => day.slots.some(slot => slot.id === preferredSlot && slot.state === "open"));
  const firstOpenDay = days.find((day) => day.slots.some((slot) => slot.state === "open"));
  const [chosenDay, setChosenDay] = useState(
    (openingDay && openingDay.label) || firstOpenDay?.label || days[0]?.label,
  );
  const [chosenId, setChosenId] = useState(openingDay && preferredSlot ? preferredSlot : "");
  const requested = service.booking_mode === "request";
  const bookingPolicy = bookingPolicyKey(service);
  const methods: PaymentMethod[] = ["clinic"];
  if (!requested && service.currency === "USD" && service.fee_cents > 0)
    methods.push(...wallets.methods);
  const [selectedMethod, setMethod] = useState<PaymentMethod>("clinic");
  const method = methods.includes(selectedMethod) ? selectedMethod : "clinic";
  const [scenario, setScenario] = useState<TestScenario>("success");
  const [emailUpdates, setEmailUpdates] = useState(
    Boolean(savedEmail && defaultEmail),
  );
  const [email, setEmail] = useState(savedEmail ?? "");
  const [reviewIntent, setReviewIntent] = useState<{
    key: string;
    slot: CheckoutSlot;
    policy: string;
    bookingPolicy: string;
    service: { name: string; minutes: number };
  } | null>(null);
  const [uncertain, setUncertain] = useState(false);
  const [error, setError] = useState("");
  const reviewing = reviewFee !== null;
  const changedTerms =
    reviewing &&
    (reviewFee !== service.fee_cents ||
      reviewIntent?.policy !== policyKey(policy) ||
      reviewIntent?.bookingPolicy !== bookingPolicy ||
      reviewIntent?.service.name !== service.visit ||
      reviewIntent?.service.minutes !== service.minutes);
  function editDetails() {
    changeStep(null);
    setReviewIntent(null);
    setUncertain(false);
  }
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
  const dayIndex = Math.max(0, days.findIndex((day) => day.label === chosenDay));
  const day = days[dayIndex];
  const visibleSlots = day?.slots ?? [];
  const selection = visibleSlots.find(
    (slot) => slot.id === chosenId && slot.state === "open",
  );
  const receiptSlot = reviewing ? reviewIntent?.slot : selection;
  const pageStart = Math.floor(dayIndex / datesPerPage) * datesPerPage;
  const visibleDates = days.slice(pageStart, pageStart + datesPerPage);
  const hasTimes = visibleSlots.some((slot) => slot.state === "open");
  const rangeHeading = visibleDates.length
    ? calendarRange
        .formatRange(
          visibleDates[0].slots[0].startsAt,
          visibleDates[visibleDates.length - 1].slots[0].startsAt,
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
    if (pending || (!selection && !(uncertain && reviewIntent))) return;
    if (!reviewing) {
      if (!selection) return;
      setReviewIntent({
        key: crypto.randomUUID(),
        slot: selection,
        policy: policyKey(policy),
        bookingPolicy,
        service: { name: service.visit, minutes: service.minutes },
      });
      setError("");
      changeStep(service.fee_cents);
      return;
    }
    const intent = reviewIntent;
    if (!intent || (!uncertain && changedTerms)) return;
    start(async () => {
      setError("");
      try {
        const result = await confirmAppointment(intent.slot.id, service.slug, {
          operationKey: intent.key,
          expectedPolicy: intent.policy,
          expectedBookingPolicy: intent.bookingPolicy,
          expectedService: intent.service,
          method,
          expectedFeeCents: reviewFee,
          scenario,
          ...(emailUpdates && emailMode ? { email } : {}),
        });
        if (result.signIn) {
          router.push(result.signIn);
          return;
        }
        setError(
          result.error ??
            "We couldn’t verify your booking. Check My appointments before trying again.",
        );
        if (result.slotUnavailable) setChosenId("");
        editDetails();
        router.refresh();
      } catch (cause) {
        unstable_rethrow(cause);
        setUncertain(true);
        setError(
          "The connection was interrupted. Retry or check My appointments.",
        );
      }
    });
  }

  return (
    <form id="booking" className="dd-book-form" onSubmit={confirm}>
      {preferredSlot && !openingDay && <p className="portal-panel" role="status">This opening is no longer available. Choose another time below.</p>}
      {chosenId && !selection && !error && (
        <p className="dd-book-alert" role="alert">
          This time is no longer available. Choose another time to continue.
        </p>
      )}
      {changedTerms && !uncertain && !error && (
        <p className="dd-book-alert" role="alert">
          The consultation details changed. Edit your details to review them.
        </p>
      )}
      {error && (
        <p role="alert" className="dd-book-alert">
          {error} <Link href="/appointments">My appointments</Link>
        </p>
      )}
      <div className="dd-checkout-grid">
        {!reviewing && (
          <section className="dd-book-fields" aria-label="Appointment details">
            <CheckoutServiceSummary service={service} />
            {firstOpenDay ? (
              <>
                <fieldset className="pf-fieldset" disabled={pending}>
                  <legend>Choose a date</legend>
                  <div className="pf-calendar-nav">
                    <span aria-live="polite">{rangeHeading}</span>
                    {days.length > datesPerPage && (
                      <div>
                        <button
                          type="button"
                          aria-label="Earlier dates"
                          disabled={pageStart === 0}
                          onClick={() =>
                            chooseDay(days[pageStart - datesPerPage].label)
                          }
                        >
                          <ChevronLeft size={17} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          aria-label="Later dates"
                          disabled={pageStart + datesPerPage >= days.length}
                          onClick={() =>
                            chooseDay(days[pageStart + datesPerPage].label)
                          }
                        >
                          <ChevronRight size={17} aria-hidden="true" />
                        </button>
                      </div>
                    )}
                  </div>
                  <div className="pf-date-options">
                    {visibleDates.map(({ label: key, slots }) => {
                      const date = slots[0].startsAt;
                      return (
                        <label key={key} className="pf-choice pf-date-option">
                          <input
                            type="radio"
                            name="date"
                            value={key}
                            checked={day.label === key}
                            onChange={() => chooseDay(key)}
                            aria-label={spokenDate.format(date)}
                          />
                          <span>
                            <small>
                              {shortWeekday.format(date)}
                            </small>
                            <strong>
                              {dayOfMonth.format(date)}
                            </strong>
                            <small>
                              {shortMonth.format(date)}
                            </small>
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
                        <span>{timeLabel(slot.startsAt)}</span>
                      </label>
                    ))}
                  </div>
                  {!hasTimes && (
                    <p className="pf-no-time" role="status">
                      All times on this date are unavailable. Choose another
                      date.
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
                      {requested
                        ? "If approved, pay the consultation fee when you arrive."
                        : "You can pay your consultation fee when you arrive."}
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
                      <p>
                        We hold this time for up to 10 minutes while you pay.
                      </p>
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
                      {requested
                        ? "Email me about my request and visit"
                        : "Email my confirmation and reminder"}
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
                            readOnly={verifiedOnly}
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
                            The pilot inbox receives email. For other addresses,
                            email previews appear in My appointments.
                          </small>
                        )}
                      </div>
                    )}
                  </fieldset>
                )}
              </>
            ) : (
              <div className="pf-no-times">
                <p>This doctor has no available appointment times.</p>
                <Link className="pf-text-link" href={resultsHref}>
                  Find another doctor{" "}
                  <ArrowRight size={16} aria-hidden="true" />
                </Link>
              </div>
            )}
          </section>
        )}
        {(firstOpenDay || reviewing) && (
          <section
            className={"dd-check-summary" + (reviewing ? " dd-in-review" : "")}
            aria-label="Booking summary"
          >
            <h2>
              {reviewing
                ? requested
                  ? "Request details"
                  : "Appointment details"
                : "Your visit"}
            </h2>
            <dl className="dd-receipt">
              <div>
                <dt>Patient</dt>
                <dd>{patientName}</dd>
              </div>
              <div>
                <dt>Visit</dt>
                <dd>
                  {service.visit} · {service.minutes} min
                </dd>
              </div>
              <div>
                <dt>Location</dt>
                <dd>
                  In person · {service.clinic}, {service.city}
                </dd>
              </div>
              <div>
                <dt>Date &amp; time</dt>
                <dd aria-live="polite">
                  {receiptSlot
                    ? clinicDate(receiptSlot.startsAt, {
                        weekday: "short",
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      }) +
                      " · " +
                      timeLabel(receiptSlot.startsAt) +
                      " CAT"
                    : "Choose a time"}
                </dd>
              </div>
              <div>
                <dt>Payment</dt>
                <dd>
                  {paymentMethodLabels[method]}
                  {method !== "clinic" && " (test)"}
                </dd>
              </div>
              {emailMode && emailUpdates && (
                <div>
                  <dt>Email updates</dt>
                  <dd>{email}</dd>
                </div>
              )}
            </dl>
            <div className="dd-total">
              <span>Consultation fee</span>
              <strong>{money(service.fee_cents)}</strong>
            </div>
            <div className="portal-terms">
              <h3>Changes and cancellations</h3>
              <p>
                {requested &&
                  "You can withdraw your request any time before a decision. If approved, the clinic’s visit rules apply. "}
                {changeTerms(policy).move} {changeTerms(policy).cancel}
              </p>
            </div>
            {reviewing && (
              <button
                type="button"
                className="dd-text dd-edit"
                disabled={pending}
                onClick={editDetails}
              >
                Edit appointment details
              </button>
            )}
            <button
              className="dd-button dd-primary"
              type="submit"
              disabled={(!uncertain && (!selection || changedTerms)) || pending}
              aria-busy={pending || undefined}
            >
              {pending
                ? requested
                  ? "Sending request…"
                  : "Booking…"
                : uncertain
                  ? requested
                    ? "Retry request"
                    : "Retry confirmation"
                  : !reviewing
                    ? requested
                      ? "Review request"
                      : "Review appointment"
                    : requested
                      ? "Request appointment"
                      : method === "clinic"
                        ? "Confirm appointment"
                        : "Book with test payment"}
              {pending ? (
                <PendingIndicator />
              ) : (
                <ArrowRight size={17} aria-hidden="true" />
              )}
            </button>
          </section>
        )}
      </div>
    </form>
  );
}
