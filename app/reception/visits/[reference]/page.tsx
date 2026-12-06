import { randomUUID } from "node:crypto";
import { ConsultationStatement } from "@/components/booking/consultation-statement";
import { ledgerEnabled } from "@/lib/practice/consultation-ledger";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Notice } from "@/components/ui/foundations";
import { BookingUpdatesRefresh } from "@/components/booking/visit-updates";
import { VisitStatus } from "@/components/booking/visit-status";
import { DeskControls } from "@/components/booking/reception-controls";
import { requireReception } from "@/lib/booking/session";
import {moveTimes} from "@/lib/booking/move-times";
import { deskVisits } from "@/lib/booking/reception";
import { appointmentSourceLabels } from "@/lib/booking/reception-types";
import { BookingReference } from "../../booking-reference";
import {
  declineReasons,
  money,
  paymentStatusLabels,
  paymentMethodLabels,
  visitTime,
} from "@/lib/booking/types";
export const metadata = { title: "Appointment | Reception | MedBook Pro" };
export default async function Details({
  params,
  searchParams,
}: {
  params: Promise<{ reference: string }>;
  searchParams: Promise<{ created?: string; updated?: string; payment?: string }>;
}) {
  const [{ reference }, q] = await Promise.all([params, searchParams]);
  const actor = await requireReception("/reception/visits/" + reference);
  const [v] = await deskVisits(actor, { reference });
  if (!v) notFound();
  const now = new Date().toISOString(),
    times =
      v.status === "confirmed" && v.starts_at > now
        ? (await moveTimes(actor, reference)).map((s) => ({
            id: s.id,
            at: s.starts_at,
          }))
        : [];
  return (
    <div className="desk-page">
      <BookingUpdatesRefresh visits={[]} monitor />
      <Link
        className="desk-back"
        href={"/reception?date=" + v.day}
        prefetch={false}
      >
        <ArrowLeft size={16} aria-hidden="true" />
        Daily queue
      </Link>
      <header className="desk-heading">
        <div>
          <h1>{v.patient}</h1>
          <BookingReference reference={v.reference} />
        </div>
        <VisitStatus value={v.status} />
      </header>
      {q.created === "1" && (
        <Notice tone="success">
          {v.request_deadline
            ? "Appointment request recorded."
            : "Appointment booked."}
        </Notice>
      )}
      {v.status === "pending_review" && v.request_deadline && (
        <Notice tone="info">
          The assigned practitioner can review this request until{" "}
          {visitTime(v.request_deadline)}.
        </Notice>
      )}
      {v.status === "declined" && v.decline_reason && (
        <Notice tone="info">{declineReasons[v.decline_reason]}</Notice>
      )}
      {q.updated === "1" && (
        <Notice tone="success">Appointment updated.</Notice>
      )}
      <div className="desk-detail">
        <section className="desk-card">
          <h2>Appointment details</h2>
          <dl className="desk-facts">
            {[
              ["Time", visitTime(v.starts_at)],
              ["Practitioner", v.doctor],
              ["Service", v.visit],
              [
                "Payment",
                money(v.amount_cents) + " · " + paymentStatusLabels[v.payment],
              ],
              ["Method", paymentMethodLabels[v.payment_method]],
              [
                "Booking source",
                v.source ? appointmentSourceLabels[v.source] : "Source not recorded",
              ],
              ...(v.clerk ? [["Entered by", v.clerk]] : []),
              ...(v.entered_at
                ? [["Entered at", visitTime(v.entered_at)]]
                : []),
            ].map(([k, val]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{val}</dd>
              </div>
            ))}
            {v.patient_phone && (
              <div>
                <dt>Patient phone</dt>
                <dd>
                  <a href={"tel:" + v.patient_phone}>{v.patient_phone}</a>
                </dd>
              </div>
            )}
          </dl>
        </section>
        {ledgerEnabled() && v.payment_method==="clinic" && <ConsultationStatement actor={actor} reference={reference} result={q.payment}/>}
        <DeskControls
          key={v.revision}
          v={v}
          times={times}
          asOf={now}
          operationKey={randomUUID()}
        />
      </div>
    </div>
  );
}
