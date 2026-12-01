"use client";
import { useActionState, useState } from "react";
import { Button, Notice } from "@/components/ui/foundations";
import {
  changeAtDesk,
  handleDelivery,
  closeEscalatedMessage,
  setReminderTiming,
} from "@/app/reception/actions";
import {
  reasonLabels,
  localDay,
  type DeskCommand,
  type DeskTime,
  type DeskVisit,
} from "@/lib/booking/reception-types";
import { TimeChoice } from "./assisted-form";
const labels: Record<DeskCommand, string> = {
  check_in: "Check in patient",
  complete: "Complete visit",
  no_show: "Mark no-show",
  cancel: "Cancel appointment",
  move: "Reschedule",
};
export function DeskControls({
  v,
  times,
  asOf,
  operationKey,
}: {
  v: DeskVisit;
  times: DeskTime[];
  asOf: string;
  operationKey: string;
}) {
  const [command, select] = useState<DeskCommand | null>(null),
    [slot, pick] = useState("");
  const [feedback, action, busy] = useActionState(changeAtDesk, {});
  const offered: DeskCommand[] = [];
  if (v.status === "checked_in") offered.push("complete");
  if (v.status === "confirmed") {
    if (v.day === localDay(new Date(asOf))) offered.push("check_in");
    if (v.starts_at > asOf) offered.push("move", "cancel");
    else offered.push("no_show");
  }
  if (!offered.length) return null;
  return (
    <section className="desk-card">
      <h2>Manage visit</h2>
      {feedback.error && (
        <Notice tone="danger" announce="alert">
          {feedback.error}
        </Notice>
      )}
      {!command ? (
        <div className="desk-actions">
          {offered.map((c, i) => (
            <Button
              variant={i === 0 ? "primary" : "secondary"}
              key={c}
              onClick={() => {
                select(c);
                pick("");
              }}
            >
              {labels[c]}
            </Button>
          ))}
        </div>
      ) : (
        <form action={action}>
          <input type="hidden" name="key" value={operationKey} />
          <input type="hidden" name="reference" value={v.reference} />
          <input type="hidden" name="revision" value={v.revision} />
          <input type="hidden" name="command" value={command} />
          <h3>{labels[command]}?</h3>
          <p>
            {
              {
                check_in: "The patient will appear in the waiting queue.",
                complete:
                  "The visit will move to Finished. Payment is recorded separately.",
                no_show:
                  "This records the missed visit and voids any unpaid pay-at-clinic fee.",
                cancel:
                  "This releases the reserved time and records a cancellation.",
                move: "Choose an open time with the same practitioner. The fee and booking reference carry over.",
              }[command]
            }
          </p>
          {command === "move" &&
            (times.length ? (
              <TimeChoice times={times} slot={slot} choose={pick} />
            ) : (
              <Notice>No alternative times are available.</Notice>
            ))}
          {(command === "cancel" || command === "move") && (
            <label>
              Reason
              <select name="reason" defaultValue="" required>
                <option value="" disabled>
                  Choose a reason
                </option>
                {Object.entries(reasonLabels).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div className="desk-actions">
            <Button
              type="submit"
              variant={
                command === "cancel" || command === "no_show"
                  ? "danger"
                  : "primary"
              }
              pending={busy}
              disabled={command === "move" && !slot}
            >
              Confirm{" "}
              {
                {
                  check_in: "check-in",
                  complete: "completion",
                  no_show: "no-show",
                  cancel: "cancellation",
                  move: "new time",
                }[command]
              }
            </Button>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => select(null)}
            >
              Go back
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}
export function NoticeControls({
  id,
  retryable,
}: {
  id: string;
  retryable: boolean;
}) {
  const [result, action, busy] = useActionState(handleDelivery, {});
  return (
    <form action={action} className="desk-actions">
      <input type="hidden" name="notice" value={id} />
      {retryable && (
        <Button
          type="submit"
          name="action"
          value="retry"
          pending={busy}
          variant="secondary"
        >
          Retry delivery
        </Button>
      )}
      <Button
        type="submit"
        name="action"
        value="handled"
        pending={busy}
        variant="secondary"
      >
        Mark followed up
      </Button>
      <Button
        type="submit"
        name="action"
        value="escalate"
        pending={busy}
        variant="secondary"
      >
        Escalate to clinic admin
      </Button>
      {result.error && <Notice tone="danger">{result.error}</Notice>}
    </form>
  );
}
export function ReminderTiming({
  settings,
}: {
  settings: {
    id: string;
    name: string;
    day_before: boolean;
    two_hours: boolean;
    revision: number;
  };
}) {
  const [result, action, busy] = useActionState(setReminderTiming, {});
  return (
    <form action={action} className="desk-card">
      <h2>{settings.name}</h2>
      <input type="hidden" name="clinic" value={settings.id} />
      <input type="hidden" name="revision" value={settings.revision} />
      <fieldset className="desk-timing">
        <legend>Send reminders before the visit</legend>
        <label className="desk-check">
          <input
            type="checkbox"
            name="day"
            defaultChecked={settings.day_before}
          />
          24 hours before
        </label>
        <label className="desk-check">
          <input
            type="checkbox"
            name="two"
            defaultChecked={settings.two_hours}
          />
          2 hours before
        </label>
      </fieldset>
      <p>
        Changes apply to new and rescheduled visits. Email follows the patient’s
        choice for that booking.
      </p>
      <Button type="submit" pending={busy}>
        Save timing
      </Button>
      {result.error && (
        <Notice tone="danger" announce="alert">
          {result.error}
        </Notice>
      )}
      {result.saved && <Notice tone="success">Reminder timing saved.</Notice>}
    </form>
  );
}

export function CloseEscalation({ id }: { id: string }) {
  const [state, action, busy] = useActionState(closeEscalatedMessage, {});
  return (
    <form action={action}>
      <input type="hidden" name="notice" value={id} />
      <Button type="submit" variant="secondary" pending={busy}>
        Mark followed up
      </Button>
      {state.error && <Notice tone="danger">{state.error}</Notice>}
    </form>
  );
}
