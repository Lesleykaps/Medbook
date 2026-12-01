import { requireOperator } from "@/lib/platform/auth";
import { protectedRead } from "@/lib/platform/page-read";
import {
  AdminPage,
  Empty,
  GovHeading,
  GovDate,
  WorkspaceFilter,
} from "@/components/platform/workspace";
import { GovForm, Confirm } from "@/components/platform/form";
import { securitySettings } from "@/lib/platform/registers";
import { human, roleLabels } from "@/lib/platform/operations";
export const metadata = { title: "Access settings" };
function Reason() {
  return (
    <label>
      Reason
      <select name="reason" required defaultValue="">
        <option value="" disabled>
          Choose a reason
        </option>
        <option value="access_review">Access review</option>
        <option value="staff_change">Staff change</option>
        <option value="suspected_compromise">
          Suspected account compromise
        </option>
      </select>
    </label>
  );
}
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ workspace?: string }>;
}) {
  const path = "/platform/settings",
    op = await requireOperator(path, "security"),
    q = await searchParams,
    data = await protectedRead(path, securitySettings(op, q.workspace));
  return (
    <AdminPage operator={op} path={path}>
      <GovHeading
        title="Access settings"
        description="Review operator assignments, recent denials and active clinic staff sessions."
      />
      <WorkspaceFilter model={data} />
      <section className="gov-panel">
        <h2>Operator assignments</h2>
        {data.operators.map((o) => (
          <details className="gov-details" key={o.id}>
            <summary>{o.name}</summary>
            <p>{o.roles.map((r) => roleLabels[r]).join(" · ")}</p>
            {o.manageable && (
              <>
                <GovForm
                  kind="security"
                  fields={{ id: o.id, workspace: data.current.id }}
                  label="Update assignment"
                >
                  <div className="gov-fields">
                    <label>
                      Change
                      <select name="action" defaultValue="grant">
                        <option value="grant">Grant role</option>
                        <option value="revoke">Revoke role</option>
                      </select>
                    </label>
                    <label>
                      Role
                      <select name="role" required defaultValue="">
                        <option value="" disabled>
                          Choose a role
                        </option>
                        {Object.entries(roleLabels)
                          .filter(([k]) => k !== "security")
                          .map(([k, v]) => (
                            <option value={k} key={k}>
                              {v}
                            </option>
                          ))}
                      </select>
                    </label>
                    <Reason />
                  </div>
                  <Confirm>
                    I reviewed the role and understand this ends the operator’s
                    sessions.
                  </Confirm>
                </GovForm>
                <GovForm
                  kind="security"
                  fields={{
                    id: o.id,
                    workspace: data.current.id,
                    action: "operator_signout",
                  }}
                  label="End operator sessions"
                >
                  <Reason />
                  <Confirm>End every session for this operator.</Confirm>
                </GovForm>
              </>
            )}
          </details>
        ))}
      </section>
      <section className="gov-panel">
        <h2>Clinic staff sessions</h2>
        {data.staff.length ? (
          data.staff.map((s) => (
            <details key={s.id} className="gov-details">
              <summary>
                {s.name} · {s.active} active{" "}
                {s.active === 1 ? "session" : "sessions"}
              </summary>
              <p>{human(s.role)}</p>
              {s.active > 0 && (
                <GovForm
                  kind="security"
                  fields={{
                    id: s.id,
                    workspace: data.current.id,
                    action: "clinic_signout",
                  }}
                  label="End staff sessions"
                >
                  <Reason />
                  <Confirm>Sign this member out of all clinic devices.</Confirm>
                </GovForm>
              )}
            </details>
          ))
        ) : (
          <Empty>No active staff accounts in this practice.</Empty>
        )}
      </section>
      <section className="gov-panel">
        <h2>Recent denied actions</h2>
        <p className="gov-muted">
          Past 24 hours in this practice, your account and operator accounts
          fully within your security assignments.
        </p>
        {data.failures.length ? (
          <ul className="gov-list">
            {data.failures.map((r) => (
              <li className="gov-row" key={r.id}>
                {human(r.action)} · {r.reason ? human(r.reason) : "Denied"}
                <GovDate value={r.occurred_at} />
              </li>
            ))}
          </ul>
        ) : (
          <Empty>No denied actions in this period.</Empty>
        )}
      </section>
    </AdminPage>
  );
}
