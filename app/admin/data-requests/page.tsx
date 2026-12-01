import { Button, StatusChip, Notice } from "@/components/ui/foundations";
import { requireRole } from "@/lib/booking/session";
import { dataRequests } from "@/lib/booking/patient-account";
import { requestKinds, requestStates } from "@/lib/booking/patient-fields";
import { processPrivacyRequest } from "@/app/patient-actions";
import {
  retentionReasons,
  requestOutcomes,
  outcomeByKind,
} from "@/lib/booking/retention";
import { visitTime } from "@/lib/booking/types";
export const metadata = {
  title: "Patient data requests | MedBook Pro",
  robots: { index: false },
};
export default async function DataRequests({
  searchParams,
}: {
  searchParams: Promise<{ changed?: string }>;
}) {
  const actor = await requireRole("admin");
  const [rows, q] = await Promise.all([dataRequests(actor), searchParams]);
  return (
    <div className="portal-wrap">
      <header className="portal-heading">
        <h1>Patient data requests</h1>
        <p>
          Review each request with the patient through the clinic’s approved
          channel.
        </p>
      </header>
      {q.changed && (
        <Notice>
          Check the current status, outcome and review date before trying again.
        </Notice>
      )}
      {rows.length ? (
        <ul className="portal-queue">
          {rows.map((r) => (
            <li className="portal-panel" key={r.id}>
              <div>
                <h2>{requestKinds[r.kind]}</h2>
                <p>
                  {r.patient} · {visitTime(r.created_at)}
                </p>
              </div>
              <StatusChip tone="info">{requestStates[r.state]}</StatusChip>
              {r.hold_reason && (
                <p>
                  Retention hold · {retentionReasons[r.hold_reason]}. Review on{" "}
                  {r.review_on}.
                </p>
              )}
              {r.outcome && <p>{requestOutcomes[r.outcome]}</p>}
              {r.state === "reviewing" &&
                r.kind === "deletion" &&
                !r.hold_reason && (
                  <details>
                    <summary>Place a retention hold</summary>
                    <form
                      action={processPrivacyRequest}
                      className="portal-form"
                    >
                      <input type="hidden" name="id" value={r.id} />
                      <input type="hidden" name="revision" value={r.revision} />
                      <input type="hidden" name="state" value={r.state} />
                      <input type="hidden" name="action" value="hold" />
                      <label className="portal-field">
                        Reason
                        <select name="reason" required>
                          {Object.entries(retentionReasons).map(
                            ([key, label]) => (
                              <option key={key} value={key}>
                                {label}
                              </option>
                            ),
                          )}
                        </select>
                      </label>
                      <label className="portal-field">
                        Review on
                        <input type="date" name="reviewOn" required />
                      </label>
                      <Button type="submit">Record hold</Button>
                    </form>
                  </details>
                )}
              {r.state !== "closed" && (
                <form action={processPrivacyRequest}>
                  <input type="hidden" name="id" value={r.id} />
                  <input type="hidden" name="state" value={r.state} />
                  <input type="hidden" name="revision" value={r.revision} />
                  <input
                    type="hidden"
                    name="action"
                    value={
                      r.hold_reason
                        ? "release"
                        : r.state === "received"
                          ? "start"
                          : "close"
                    }
                  />
                  {r.state === "reviewing" && !r.hold_reason && (
                    <label className="portal-field">
                      Outcome communicated to patient
                      <select required name="outcome" defaultValue="">
                        <option value="" disabled>
                          Select outcome
                        </option>
                        {(
                          [outcomeByKind[r.kind], "request_withdrawn"] as const
                        ).map((key) => (
                          <option key={key} value={key}>
                            {requestOutcomes[key]}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  <Button variant="secondary" type="submit">
                    {r.state === "received"
                      ? "Start review"
                      : r.hold_reason
                        ? "Release retention hold"
                        : "Record outcome and close"}
                  </Button>
                </form>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <div className="portal-empty">
          <h2>No patient requests</h2>
          <p>Requests from accounts at your clinic appear here.</p>
        </div>
      )}
    </div>
  );
}
