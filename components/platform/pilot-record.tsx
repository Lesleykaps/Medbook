import type { PilotRecord } from "@/lib/platform/pilot-approval";
import { GovDate } from "./workspace";

export function PilotRecordSummary({ record }: { record: PilotRecord }) {
  const terms = record.offering_snapshot;
  const plan = record.proposal;
  const fee = new Intl.NumberFormat("en", { style: "currency", currency: terms.currency }).format(terms.feeCents / 100);
  return (
    <>
      <h2>{terms.clinic} · {terms.service}</h2>
      <p>{terms.doctor} · {terms.minutes} minutes · {fee} · {terms.bookingMode === "request" ? "Clinic reviews requests" : "Instant confirmation"}</p>
      <p>
        {record.status === "approved" ? (record.booking_open ? "Sign-off approved" : "Sign-off needs renewal") :
          record.status === "submitted" ? "Awaiting MedBook review" : record.status === "declined" ? "Declined" : "Revoked"}
        {" · Submitted "}<GovDate value={record.submitted_at}/>
      </p>
      <dl>
        <dt>Signed agreement reference</dt><dd>{plan.agreement}</dd>
        <dt>Patient notice version</dt><dd>{plan.notice}</dd>
        <dt>Backup location</dt><dd>{plan.backupRegion}</dd>
        <dt>Backup retention</dt><dd>{plan.backupDays} days</dd>
      </dl>
    </>
  );
}
