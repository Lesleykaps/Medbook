import type { Appointment } from "./booking";

export function dayInHarare(offsetDays = 0) {
  return new Intl.DateTimeFormat("en-CA",{ timeZone: "Africa/Harare", year: "numeric", month: "2-digit", day: "2-digit" })
    .format(new Date(Date.now()+offsetDays*86400000));
}
export function canChangeAppointment(a: Appointment, practitioner: boolean) {
  return ["pending","confirmed"].includes(a.status) &&
    (practitioner || a.starts_at.getTime()>Date.now()+Number(a.policy_snapshot.cancellationNoticeHours ?? 24)*3600000);
}
