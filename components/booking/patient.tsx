"use client";

import * as AlertDialog from "@radix-ui/react-alert-dialog";
import {
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  Clock3,
  MapPin,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition, type FormEvent } from "react";
import { retryPayment, switchView, updateBooking } from "@/app/booking-actions";
import { withinChangeWindow } from "@/lib/booking/change-policy";
import { isUpcomingVisit } from "@/lib/booking/patient-fields";
import { Notice } from "@/components/ui/foundations";
import { VisitStatus, visitTones } from "./visit-status";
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
  paymentSummary,
  timeLabel,
  type TestScenario,
  type Visit,
  type WalletAvailability,
} from "@/lib/booking/types";

import { TestOutcome } from "./wallet-test-outcome";

function CancelVisit({ visit }: { visit: Visit }) {
  const withdrawing = visit.status === "pending_review";
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();

  const cancelKey = useRef<string | null>(null);
  function cancel() {
    cancelKey.current ??= crypto.randomUUID();
    start(async () => {
      setError("");
      try {
        const result = await updateBooking(
          "cancel",
          visit.reference,
          undefined,
          { method: "clinic", operationKey: cancelKey.current! },
          visit.revision,
        );
        if (result.signIn) {
          router.push(result.signIn);
          return;
        }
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
          {withdrawing ? "Withdraw request" : "Cancel appointment"}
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
          <AlertDialog.Title>
            {withdrawing
              ? "Withdraw this request?"
              : "Cancel this appointment?"}
          </AlertDialog.Title>
          <AlertDialog.Description>
            Your {timeLabel(visit.starts_at)}{" "}
            {withdrawing ? "request" : "visit"} with {visit.doctor} on{" "}
            {dayKey(visit.starts_at)} will be{" "}
            {withdrawing ? "withdrawn" : "cancelled"}. The time will be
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
                {withdrawing ? "Keep request" : "Keep visit"}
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
                {withdrawing
                  ? pending
                    ? "Withdrawing…"
                    : "Confirm withdrawal"
                  : pending
                    ? "Cancelling…"
                    : "Confirm cancellation"}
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

export function AppointmentRecord({
  visit,
  demo,
  upcoming,
  wallets,
  asOf,
  detail = false,
}: {
  visit: Visit;
  demo: boolean;
  upcoming: boolean;
  wallets: WalletAvailability;
  asOf: string;
  detail?: boolean;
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
            <VisitStatus value={visit.status} />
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
      {visit.credential_followup && (
        <div className="visit-hold credential-followup">
          <strong>Contact your clinic before this visit.</strong>
          <p>
            Your appointment is still on the diary. The clinic is reviewing
            availability and can help you arrange another practitioner or time.
          </p>
          <Link className="portal-text" href="/doctors">
            Find another practitioner
          </Link>
        </div>
      )}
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
      {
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
          {!detail && (
            <Link
              className="portal-text"
              href={"/appointments/" + visit.reference}
            >
              View appointment details
            </Link>
          )}
          {upcoming &&
            visit.patient_moves_enabled &&
            !visit.credential_followup &&
            visit.status === "confirmed" &&
            withinChangeWindow(
              visit.starts_at,
              visit.move_notice_minutes,
              asOf,
            ) && (
              <Link
                className="portal-text"
                href={"/appointments/" + visit.reference + "/reschedule"}
              >
                Reschedule
              </Link>
            )}
          {upcoming && visit.status === "pending_review" && (
            <CancelVisit visit={visit} />
          )}
          {["declined", "request_expired"].includes(visit.status) && (
            <Link className="portal-text" href="/doctors">
              Find another time
            </Link>
          )}
          {upcoming &&
            (visit.status === "confirmed" ||
              visit.status === "awaiting_payment") &&
            withinChangeWindow(
              visit.starts_at,
              visit.cancel_notice_minutes,
              asOf,
            ) && <CancelVisit visit={visit} />}
        </div>
      }
    </article>
  );
}

export function PatientVisits({
  visits,
  focus,
  showGuestRecoveryHint = false,
  demo,
  asOf,
  wallets,
}: {
  visits: Visit[];
  focus?: string;
  showGuestRecoveryHint?: boolean;
  demo: boolean;
  asOf: string;
  wallets: WalletAvailability;
}) {
  const isUpcoming = (visit: Visit) => isUpcomingVisit(visit, asOf);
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
      {focus && !selected && (
        <Notice tone="info">
          That appointment is unavailable to this account. You can view your
          appointments below.
        </Notice>
      )}
      {selected && (
        <Notice
          tone={visitTones[selected.status]}
          title={
            selected.status === "confirmed"
              ? "Appointment confirmed"
              : appointmentStatusLabels[selected.status]
          }
        >
          Booking reference <b>{selected.reference}</b>.{" "}
          {paymentSummary(selected)}
          {showGuestRecoveryHint && (
            <p>If you booked as a guest, save your reference to find this booking later.</p>
          )}
        </Notice>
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
                asOf={asOf}
              />
            ))}
          </section>
        ))}
    </div>
  );
}
