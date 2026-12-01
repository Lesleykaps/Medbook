import { createHash } from "node:crypto";
import { sessionActor } from "@/lib/booking/session";
import { visitsFor } from "@/lib/booking/store";
export const dynamic = "force-dynamic";
const noStore = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
};
const stamp = (date: string | number) =>
  new Date(date)
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}Z$/, "Z");
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ reference: string }> },
) {
  const actor = await sessionActor();
  if (!actor) return new Response(null, { status: 401, headers: noStore });
  if (actor.role !== "patient")
    return new Response(null, { status: 404, headers: noStore });
  const { reference } = await params;
  const [v] = await visitsFor(actor, reference);
  if (!v || v.status !== "confirmed")
    return new Response(null, { status: 404, headers: noStore });
  const uid = createHash("sha256")
    .update(actor.workspace + "/" + reference)
    .digest("hex")
    .slice(0, 36);
  const body = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//MedBook//Appointments//EN",
    "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT",
    "UID:" + uid + "@medbook.invalid",
    "DTSTAMP:" + stamp(Date.now()),
    "DTSTART:" + stamp(v.starts_at),
    "DTEND:" + stamp(Date.parse(v.starts_at) + v.minutes * 60000),
    "SEQUENCE:" + v.revision,
    "SUMMARY:Appointment",
    "CLASS:PRIVATE",
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");
  return new Response(body, {
    headers: {
      ...noStore,
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'attachment; filename="appointment.ics"',
    },
  });
}
