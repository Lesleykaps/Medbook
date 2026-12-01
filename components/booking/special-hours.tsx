import { exceptionHours } from "@/lib/practice/settings";
import { db } from "@/lib/booking/database";
import { PracticeForm } from "./practice-form";
import { localDay } from "@/lib/booking/reception-types";
import { timeLabel } from "@/lib/booking/calendar";
import { visitTime, type Actor } from "@/lib/booking/types";
export async function SpecialHours({
  actor,
  id,
  revision,
}: {
  actor: Actor;
  id: string;
  revision: number;
}) {
  const [special, preview] = await Promise.all([
    exceptionHours(actor, id),
    db().query(
      "SELECT starts_at FROM practice_slot_options WHERE workspace_id=$1 AND doctor_id=$2 AND offered AND free ORDER BY starts_at LIMIT 6",
      [actor.workspace, id],
    ),
  ]);
  return (
    <section className="practice-page">
      <div className="practice-grid">
        <section className="practice-panel">
          <h2>Special opening hours</h2>
          <p>
            Replace the weekly hours for a date. Add two periods to leave a
            break.
          </p>
          <PracticeForm
            op="exception"
            values={{ id, revision }}
            label="Publish special hours"
          >
            <label>
              Exception date
              <input type="date" name="day" min={localDay()} required />
            </label>
            <label>
              Opens
              <input name="start" type="time" step="900" required />
            </label>
            <label>
              Closes
              <input name="end" type="time" step="900" required />
            </label>
          </PracticeForm>
          {Array.from(new Set(special.map((x) => x.day))).map((day) => (
            <details key={day}>
              <summary>
                {day} ·{" "}
                {special
                  .filter((x) => x.day === day)
                  .map((x) => timeLabel(x.start) + "–" + timeLabel(x.end))
                  .join(", ")}
              </summary>
              <PracticeForm
                op="removeException"
                values={{ id, revision, day }}
                label="Restore weekly hours for this date"
              />
            </details>
          ))}
        </section>
        <section className="practice-panel">
          <h2>Bookable times</h2>
          <p>Next available visits in Harare time.</p>
          {preview.rows.length ? (
            <ol className="practice-list">
              {preview.rows.map((r) => (
                <li key={r.starts_at.toISOString()}>
                  <time dateTime={r.starts_at.toISOString()}>
                    {visitTime(r.starts_at.toISOString())}
                  </time>
                </li>
              ))}
            </ol>
          ) : (
            <p>No bookable times in the current horizon.</p>
          )}
        </section>
      </div>
    </section>
  );
}
