import Link from "next/link";
import type { Appointment } from "@/lib/v2/booking";
import { canChangeAppointment } from "@/lib/v2/booking-view";
import { ConfirmSubmit } from "@/components/v2/confirm-submit";

const when = (value: Date) => new Intl.DateTimeFormat("en-ZW",{ dateStyle: "full", timeStyle: "short", timeZone: "Africa/Harare" }).format(value);
export function AppointmentDetail({ appointment: a, history, slots, day, role, updated, error }: {
  appointment: Appointment; history: { kind: string; created_at: Date }[];
  slots: { startsAt: string }[]; day: string; role: "patient" | "guest" | "practitioner";
  updated?: string; error?: string;
}) {
  const canChange = canChangeAppointment(a,role === "practitioner");
  const base = role === "practitioner" ? "/v2/pro/appointments" : role === "guest" ? "/v2/guest/booking" : "/v2/patient/appointments";
  const snapshot = a.policy_snapshot?.consultingVenue;
  const venue = snapshot && typeof snapshot === "object" && "label" in snapshot && "address" in snapshot && "city" in snapshot &&
    typeof snapshot.label === "string" && typeof snapshot.address === "string" && typeof snapshot.city === "string"
    ? `${snapshot.label}, ${snapshot.address}, ${snapshot.city}` : null;
  return <div className="v2-appointment-detail">
    <p>{role === "guest" ? <Link href="/v2/guest/recover">← Guest booking recovery</Link> : <Link href={base}>← All appointments</Link>}</p>
    {updated && <p role="status" className="v2-note">Appointment updated: {updated.replaceAll("_"," ")}.</p>}
    {error && <p role="alert" className="v2-error">This action could not be completed ({error}). Refresh the appointment and try again.</p>}
    <div className="v2-review-summary"><p className="v2-detail-status"><span className={`v2-status-pill v2-status-pill--${a.status}`}>{a.status.replaceAll("_"," ")}</span>{a.status === "pending" ? "Awaiting practitioner approval" : a.status === "confirmed" ? "Your appointment is confirmed" : "Appointment record"}</p><p><strong>Reference:</strong> {a.reference}</p>
      <p><strong>Practitioner:</strong> {a.public_name}</p><p><strong>Service:</strong> {a.service_name}</p>
      <p><strong>Date and time:</strong> {when(a.starts_at)} (Africa/Harare)</p>
      <p><strong>Fee:</strong> {a.currency} {(a.fee_minor/100).toFixed(2)}</p>
      <p><strong>Consulting venue:</strong> {venue ?? "This older booking has no saved venue. Confirm the location directly with the practitioner before visiting."}</p>
      {a.status === "pending" && a.request_expires_at && <p><strong>Approval deadline:</strong> {when(a.request_expires_at)}</p>}
      {role === "practitioner" && <p><strong>Patient:</strong> {a.patient_name || a.guest_name} · {a.patient_email || a.guest_email}{a.guest_phone && ` · ${a.guest_phone}`}</p>}
    </div>
    {role === "practitioner" && a.status === "pending" && <div className="v2-action-row">
      <form action="/api/v2/booking/accept" method="post"><input type="hidden" name="reference" value={a.reference} /><button type="submit">Accept request</button></form>
      <form action="/api/v2/booking/decline" method="post"><input type="hidden" name="reference" value={a.reference} /><ConfirmSubmit message="Decline this appointment request? The patient will be notified.">Decline request</ConfirmSubmit></form>
    </div>}
    {role === "practitioner" && a.status === "confirmed" && a.starts_at <= new Date() && <div className="v2-action-row">
      <form action="/api/v2/booking/complete" method="post"><input type="hidden" name="reference" value={a.reference} /><button type="submit">Mark completed</button></form>
      <form action="/api/v2/booking/no_show" method="post"><input type="hidden" name="reference" value={a.reference} /><ConfirmSubmit message="Mark this appointment as a no-show?">Mark no-show</ConfirmSubmit></form>
    </div>}
    {canChange && <><h2>Manage appointment</h2><div className="v2-action-row">
      <form action="/api/v2/booking/cancel" method="post"><input type="hidden" name="reference" value={a.reference} />{role === "guest" && <input type="hidden" name="guestManage" value="1" />}{role === "practitioner" && <input type="hidden" name="practitionerManage" value="1" />}<ConfirmSubmit message="Cancel this appointment? This action cannot be undone.">Cancel appointment</ConfirmSubmit></form>
    </div>
      <form className="v2-form v2-inline-form" action={role === "practitioner" ? `/v2/pro/appointments/${a.reference}` : role === "patient" ? `/v2/patient/appointments/${a.reference}` : "/v2/guest/booking"} method="get">
        <label>Choose a new date<input name="day" type="date" defaultValue={day} required /></label><button type="submit">Show times</button></form>
      {slots.length > 0 && <div className="v2-slot-grid">{slots.map(slot => <form key={slot.startsAt} action="/api/v2/booking/reschedule" method="post">
        <input type="hidden" name="reference" value={a.reference} /><input type="hidden" name="startsAt" value={slot.startsAt} />{role === "guest" && <input type="hidden" name="guestManage" value="1" />}{role === "practitioner" && <input type="hidden" name="practitionerManage" value="1" />}
        <ConfirmSubmit message="Move this appointment to the selected time?">{new Intl.DateTimeFormat("en-ZW",{ timeZone: "Africa/Harare", hour: "2-digit", minute: "2-digit" }).format(new Date(slot.startsAt))}</ConfirmSubmit>
      </form>)}</div>}</>}
    <h2>Appointment history</h2>{history.length ? <ol className="v2-event-list">{history.map((item,index) => <li key={index}><strong>{item.kind.replaceAll("_"," ")}</strong><span>{when(item.created_at)}</span></li>)}</ol> : <p>No changes have been recorded yet.</p>}
  </div>;
}
