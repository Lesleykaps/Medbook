import { requireOperator } from "@/lib/platform/auth";
import { protectedRead } from "@/lib/platform/page-read";
import {
  supportQueue,
  topicLabels,
  caseStates,
  resolutionLabels,
  caseRef,
} from "@/lib/platform/operations";
import {
  AdminPage,
  Empty,
  GovHeading,
  GovDate,
  State,
  WorkspaceFilter,
} from "@/components/platform/workspace";
import { GovForm, Confirm } from "@/components/platform/form";
export const metadata = { title: "Support and complaints" };
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ workspace?: string; state?: string }>;
}) {
  const path = "/platform/support",
    op = await requireOperator(path, "support"),
    q = await searchParams,
    data = await protectedRead(path, supportQueue(op, q.workspace, q.state));
  return (
    <AdminPage operator={op} path={path}>
      <GovHeading
        title="Support and complaints"
        description="Triage software issues, complaints about care and privacy incidents. Keep clinical follow-up with the responsible clinic."
      />
      <WorkspaceFilter model={data}>
        <label>
          Case status
          <select name="state" defaultValue={data.filter}>
            <option value="outstanding">All outstanding</option>
            {Object.entries(caseStates).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
      </WorkspaceFilter>
      <section className="gov-panel">
        <h2>Case queue</h2>
        {data.cases.length === 0 && <Empty>No cases match this view.</Empty>}
        {data.cases.map((r) => {
          const fields = {
            id: r.id,
            workspace: data.current.id,
            revision: r.revision,
          };
          return (
            <article className="gov-details" key={r.id}>
              <div className="gov-row">
                <div>
                  <h3>{topicLabels[r.topic]}</h3>
                  <small>
                    {caseRef(r.id)} · <GovDate value={r.opened_at} />
                  </small>
                </div>
                <div>
                  <State value={r.state} />
                  <small>{r.assigned_name ?? "Unassigned"}</small>
                </div>
              </div>
              {r.resolution && <p>{resolutionLabels[r.resolution]}</p>}
              {r.state === "open" && (
                <GovForm
                  kind="support"
                  fields={{ ...fields, action: "claim" }}
                  label="Claim report"
                />
              )}
              {r.state === "resolved" && (
                <GovForm
                  kind="support"
                  fields={{ ...fields, action: "reopen" }}
                  label="Reopen report"
                />
              )}
              {r.state === "in_progress" && r.assigned_to === op.id && (
                <details className="gov-details">
                  <summary>Escalate report</summary>
                  <GovForm
                    kind="support"
                    fields={{ ...fields, action: "escalate" }}
                    label="Record escalation"
                  >
                    <label>
                      Escalation destination
                      <select name="reason" defaultValue="" required>
                        <option value="" disabled>
                          Choose a destination
                        </option>
                        <option value="practice_lead">Practice lead</option>
                        <option value="privacy_lead">Privacy lead</option>
                        <option value="service_owner">Service owner</option>
                      </select>
                    </label>
                    <Confirm>I have arranged this handoff.</Confirm>
                  </GovForm>
                </details>
              )}
              {["in_progress", "escalated"].includes(r.state) &&
                r.assigned_to === op.id && (
                  <details className="gov-details">
                    <summary>Resolve report</summary>
                    <GovForm
                      kind="support"
                      fields={{ ...fields, action: "resolve" }}
                      label="Resolve report"
                    >
                      <label>
                        Resolution
                        <select name="reason" required defaultValue="">
                          <option value="" disabled>
                            Choose a resolution
                          </option>
                          {Object.entries(resolutionLabels)
                            .filter(([k]) =>
                              r.topic === "clinical_complaint"
                                ? k === "referred_to_clinic"
                                : r.topic === "privacy_incident"
                                  ? k === "privacy_reviewed"
                                  : true,
                            )
                            .map(([k, v]) => (
                              <option key={k} value={k}>
                                {v}
                              </option>
                            ))}
                        </select>
                      </label>
                      <Confirm>
                        I have completed the recorded follow-up.
                      </Confirm>
                    </GovForm>
                  </details>
                )}
            </article>
          );
        })}
        {data.more && (
          <p>
            Showing the oldest 100 cases. Use a status filter to narrow the
            queue.
          </p>
        )}
      </section>
    </AdminPage>
  );
}
