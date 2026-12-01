import { channelsEnabled } from "@/lib/booking/channel-preferences";
import { requireRole } from "@/lib/booking/session";
import Link from "next/link";
import { noticeKindLabels } from "@/lib/booking/types";
import {
  clinicEscalations,
  reminderSettings,
} from "@/lib/booking/reception-messages";
import {
  ReminderTiming,
  CloseEscalation,
} from "@/components/booking/reception-controls";
import "../../reception/reception.css";
export const metadata = { title: "Reminder timing | MedBook Pro" };
export default async function Reminders() {
  const actor = await requireRole("admin");
  const [rows, cases] = await Promise.all([
    reminderSettings(actor),
    clinicEscalations(actor),
  ]);
  return (
    <div className="desk-page">
      <header className="desk-heading">
        <h1>Reminder timing</h1>
        {channelsEnabled(actor) && <Link className="portal-text" href="/admin/reminders/channels">Review mobile notice permissions and deliveries</Link>}
      </header>
      <div className="desk-settings">
        {rows.map((s) => (
          <ReminderTiming key={s.id} settings={s} />
        ))}
        <section className="desk-card">
          <h2>Escalated messages</h2>
          {cases.length ? (
            <ul className="desk-outbox">
              {cases.map((n) => (
                <li key={n.id}>
                  <strong>{noticeKindLabels[n.kind]}</strong>
                  <p>
                    <Link href={"/admin/appointments?ref=" + n.reference}>
                      {n.reference}
                    </Link>{" "}
                    ·{" "}
                    {n.closed
                      ? "Followed up"
                      : n.current
                        ? "Needs follow-up"
                        : "Appointment has changed"}
                  </p>
                  {!n.closed && <CloseEscalation id={n.id} />}
                </li>
              ))}
            </ul>
          ) : (
            <p>No messages have been escalated by reception.</p>
          )}
        </section>
      </div>
    </div>
  );
}
