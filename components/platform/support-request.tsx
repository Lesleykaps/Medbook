import { randomUUID } from "node:crypto";
import type { Actor } from "@/lib/booking/types";
import {
  mySupportCases,
  caseRef,
  topicLabels,
  resolutionLabels,
} from "@/lib/platform/operations";
import { GovForm } from "./form";
import { GovHeading, Empty, GovDate, State } from "./workspace";
export async function SupportRequest({ actor }: { actor: Actor }) {
  const cases = await mySupportCases(actor);
  return (
    <div className="gov-surface">
      <GovHeading
        title="Help and complaints"
        description="Report an issue to the team assigned to your practice, then follow its progress here."
      />
      <div className="gov-two">
        <section className="gov-panel">
          <h2>Report an issue</h2>
          <GovForm
            kind="report"
            fields={{ key: randomUUID() }}
            label="Submit report"
          >
            <label>
              Issue category
              <select name="topic" required defaultValue="">
                <option value="" disabled>
                  Choose an issue
                </option>
                {Object.entries(topicLabels).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            <p className="gov-muted">
              The team receives the selected category. Complaints about care go
              to the clinic for follow-up. Use your clinic’s urgent contact for
              an immediate care concern.
            </p>
          </GovForm>
        </section>
        <section className="gov-panel">
          <h2>Your reports</h2>
          {cases.length ? (
            <ul className="gov-list">
              {cases.map((row) => (
                <li className="gov-row" key={row.id}>
                  <div>
                    <strong>{topicLabels[row.topic]}</strong>
                    <small>
                      {caseRef(row.id)} · <GovDate value={row.updated_at} />
                    </small>
                    {row.resolution && (
                      <span>{resolutionLabels[row.resolution]}</span>
                    )}
                  </div>
                  <State value={row.state} />
                </li>
              ))}
            </ul>
          ) : (
            <Empty>You have no reports.</Empty>
          )}
        </section>
      </div>
    </div>
  );
}
