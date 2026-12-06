import Link from "next/link";
import { appointmentStatusLabels, type Actor } from "@/lib/booking/types";
import { practiceReport } from "@/lib/practice/reports";
import { ledgerEnabled } from "@/lib/practice/consultation-ledger";
export async function PracticeReport({
  actor,
  days,
}: {
  actor: Actor;
  days: number;
}) {
  const report = await practiceReport(actor, days);
  const counts = new Map<string, number>(),
    sources = new Map<string, number>(),
    weeks = new Map<string, number>();
  for (const row of report.activity) {
    counts.set(row.status, (counts.get(row.status) ?? 0) + row.count);
    sources.set(row.source, (sources.get(row.source) ?? 0) + row.count);
    const date = new Date(row.day + "T12:00:00Z");
    date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
    const week = date.toISOString().slice(0, 10);
    weeks.set(week, (weeks.get(week) ?? 0) + row.count);
  }
  const attended =
    (counts.get("completed") ?? 0) + (counts.get("checked_in") ?? 0);
  const decided = attended + (counts.get("no_show") ?? 0);
  const sourceLabels: Record<string, string> = {
    online: "Online via MedBook",
    unknown: "Source not recorded",
    phone: "Phone",
    walk_in: "Walk-in",
    whatsapp: "Clinic-assisted WhatsApp",
  };
  return (
    <div className="portal-wrap">
      <header className="portal-heading">
        <h1>Practice reports</h1>
        <p>
          Appointments scheduled from {report.range.first} to{" "}
          {report.range.last} · Harare time
        </p>
      </header>
      <nav className="patient-footer-links" aria-label="Reporting period">
        {[7, 30, 90].map((n) => (
          <Link
            className="portal-text"
            aria-current={n === days ? "page" : undefined}
            href={"/admin/analytics?days=" + n}
            key={n}
          >
            {n} days
          </Link>
        ))}
      </nav>
      <div className="portal-columns">
        <div className="portal-card-stack">
          <section className="portal-panel">
            <h2>Appointment outcomes</h2>
            {counts.size ? (
              <dl>
                {[...counts].map(([key, count]) => (
                  <div key={key}>
                    <dt>
                      {
                        appointmentStatusLabels[
                          key as keyof typeof appointmentStatusLabels
                        ]
                      }
                    </dt>
                    <dd>{count}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p>No appointments in this period.</p>
            )}
            <p>
              Attendance among visits marked arrived, completed or missed ·{" "}
              {decided
                ? Math.round((attended / decided) * 100) + "%"
                : "No outcomes recorded"}{" "}
              ({attended} of {decided})
            </p>
            <p>
              Occupied published start times · {report.capacity.occupied} of{" "}
              {report.capacity.published}. Blocked starts are excluded.
            </p>
          </section>
          <section className="portal-panel">
            <h2>Bookings by week</h2>
            {weeks.size ? (
              <dl>
                {[...weeks].map(([week, n]) => (
                  <div key={week}>
                    <dt>Week of {week}</dt>
                    <dd>{n}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p>No bookings in this period.</p>
            )}
          </section>
          <section className="portal-panel">
            <h2>Clinic consultation payments</h2>
            <p>
              Totals use the date of the booked visit. Collections and refunds
              include amounts recorded against those visits through today.
            </p>
            {report.revenue.map((row) => (
              <div key={row.currency}>
                <h3>{row.currency}</h3>
                <dl>
                  {[
                    ["Agreed fees", row.agreed],
                    ["Received", row.collected],
                    ["Refunded", row.refunded],
                    ["Outstanding", row.outstanding],
                  ].map(([label, value]) => (
                    <div key={label}>
                      <dt>{label}</dt>
                      <dd>
                        {row.currency} {(Number(value) / 100).toFixed(2)}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
            ))}
            {!report.revenue.length && (
              <p>No pay-at-clinic visits in this period.</p>
            )}
          </section>
        </div>
        <aside className="portal-side">
          <section>
            <h2>Booking sources</h2>
            {sources.size ? (
              <dl>
                {[...sources].map(([s, n]) => (
                  <div key={s}>
                    <dt>{sourceLabels[s] ?? s}</dt>
                    <dd>{n}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p>No bookings recorded.</p>
            )}
          </section>
          {ledgerEnabled() && (
            <section>
              <h2>Find a clinic payment</h2>
              <form
                className="portal-form"
                method="get"
                action="/admin/analytics"
              >
                <label className="portal-field">
                  Appointment reference
                  <input name="reference" required placeholder="MB-…" />
                </label>
                <button className="market-cta" type="submit">
                  Open payment record
                </button>
              </form>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}
