import Link from "next/link";
import { notFound } from "next/navigation";
import {
  AdminPage,
  GovHeading,
  GovDate,
  State,
  Empty,
} from "@/components/platform/workspace";
import { GovForm, Confirm } from "@/components/platform/form";
import { requireOperator } from "@/lib/platform/auth";
import { verificationDetail } from "@/lib/platform/verification";
import {
  decisionReasons,
  VerificationError,
  type ReviewDecision,
  type CaseItem,
} from "@/lib/platform/verification-types";
import { PlatformAccessError } from "@/lib/platform/identity";
import { human, isUuid } from "@/lib/platform/operations";
export const metadata = { title: "Credential review" };
const labels: Record<ReviewDecision, string> = {
  claim: "Claim case",
  request_information: "Request information",
  reject: "Reject submission",
  approve: "Approve credential",
  suspend: "Suspend credential",
  reinstate: "Reinstate credential",
};
function Decision({
  item,
  action,
}: {
  item: CaseItem;
  action: ReviewDecision;
}) {
  const registry = ["approve", "reinstate"].includes(action);
  return (
    <GovForm
      kind="verification"
      fields={{ id: item.id, version: item.version, action }}
      label={labels[action]}
    >
      {action === "claim" ? (
        <input name="reason" type="hidden" value="assigned_review" />
      ) : (
        <label>
          Reason
          <select name="reason" required defaultValue="">
            <option value="" disabled>
              Choose a reason
            </option>
            {Object.entries(decisionReasons[action]).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
      )}
      {registry && (
        <div className="gov-fields">
          <label>
            Registry reference
            <input name="registryRef" maxLength={120} required />
          </label>
          <label>
            Registry check date
            <input type="date" name="checkedOn" required />
          </label>
          <label>
            Valid through
            <input type="date" name="expiresOn" required />
          </label>
        </div>
      )}
      {registry && item.kind === "provider" && (
        <p className="gov-muted">
          Approval can publish the submitted professional scope and check date
          on the practitioner profile.
        </p>
      )}
      {["suspend", "reinstate"].includes(action) && (
        <Confirm>
          I have reviewed the effect on this listing and its existing visits.
        </Confirm>
      )}
    </GovForm>
  );
}
export default async function Detail({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const path = "/platform/verification/" + id,
    op = await requireOperator(path, "verification");
  const data = await verificationDetail(op, id).catch((e) => {
    if (e instanceof VerificationError || e instanceof PlatformAccessError)
      notFound();
    throw e;
  });
  if (!data) notFound();
  const { item, evidence, history } = data;
  const facts = data.submittedFacts as Record<string, unknown>;
  const publicFields: Record<string, string> = {
    name: "Facility",
    city: "City",
    doctor: "Practitioner",
    speciality: "Speciality",
    discipline: "Discipline",
    qualifications: "Qualifications",
    languages: "Languages",
    visit: "Service",
    minutes: "Minutes",
    fee_cents: "Fee",
  };
  const actions: ReviewDecision[] =
    item.status === "submitted"
      ? ["claim"]
      : item.status === "under_review" && item.assigned_id === op.id
        ? ["approve", "request_information", "reject"]
        : item.status === "approved"
          ? ["suspend"]
          : item.status === "suspended"
            ? ["reinstate"]
            : [];
  return (
    <AdminPage operator={op} path={path}>
      <nav className="gov-links" aria-label="Verification breadcrumb">
        <Link href="/platform/verification">Verification queue</Link>
      </nav>
      <GovHeading
        title={item.label}
        description={
          (item.kind === "facility"
            ? "Facility licence"
            : "Practitioner registration") +
          " · " +
          item.facility
        }
      >
        <div className="gov-case-tools">
          <State value={item.status} />
          {actions.length > 0 && (
            <a href="#case-decision" className="gov-button gov-jump">
              Go to decision
            </a>
          )}
        </div>
      </GovHeading>
      <div className="gov-two">
        <div>
          <section className="gov-panel">
            <h2>Submitted credential</h2>
            <dl className="gov-facts">
              <div>
                <dt>Regulator</dt>
                <dd>{item.regulator}</dd>
              </div>
              <div>
                <dt>Registration number</dt>
                <dd>{item.registration}</dd>
              </div>
              <div>
                <dt>Assigned reviewer</dt>
                <dd>{item.assigned_name ?? "Unassigned"}</dd>
              </div>
            </dl>
            <p>
              <strong>Scope</strong>
              <br />
              {item.scope}
            </p>
            <details className="gov-details">
              <summary>Submitted listing details</summary>
              <dl className="gov-facts">
                {Object.entries(publicFields).flatMap(([k, label]) => {
                  const v = facts[k];
                  if (v === undefined || v === null) return [];
                  const display =
                    k === "fee_cents" && typeof v === "number"
                      ? String(facts.currency ?? "USD") +
                        " " +
                        (v / 100).toFixed(2)
                      : Array.isArray(v)
                        ? v.join(", ")
                        : String(v);
                  return [
                    <div key={k}>
                      <dt>{label}</dt>
                      <dd>{display}</dd>
                    </div>,
                  ];
                })}
              </dl>
            </details>
            {item.checked_on && (
              <dl className="gov-facts">
                <div>
                  <dt>Registry check</dt>
                  <dd>{item.checked_on}</dd>
                </div>
                <div>
                  <dt>Registry reference</dt>
                  <dd>{item.registry_reference}</dd>
                </div>
                <div>
                  <dt>Expiry</dt>
                  <dd>
                    <GovDate value={item.expires_at} />
                  </dd>
                </div>
              </dl>
            )}
          </section>
          <section className="gov-panel">
            <h2>Protected evidence</h2>
            {evidence.length ? (
              <ul className="gov-list">
                {evidence.map((file) => (
                  <li className="gov-row" key={file.id}>
                    <div>
                      <strong>{file.name}</strong>
                      <small>
                        {file.bytes_count} bytes ·{" "}
                        <GovDate value={file.added_at} />
                      </small>
                      <State value={file.status} />
                    </div>
                    {file.status !== "rejected" && (
                      <form method="post" action={path + "/evidence"}>
                        <input name="evidence" type="hidden" value={file.id} />
                        <button className="gov-button" type="submit">
                          Open evidence
                        </button>
                      </form>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <Empty>No evidence submitted.</Empty>
            )}
          </section>
          <section className="gov-panel">
            <h2>Case history</h2>
            <ol className="gov-list">
              {history.map((h) => (
                <li key={h.id} className="gov-row">
                  <div>
                    <strong>{human(h.action)}</strong>
                    <small>
                      {h.actor} · {human(h.reason)}
                    </small>
                  </div>
                  <GovDate value={h.created_at} />
                </li>
              ))}
            </ol>
          </section>
        </div>
        <aside>
          <section className="gov-panel">
            <h2 id="case-decision" tabIndex={-1}>
              Decision
            </h2>
            <p className="gov-notice">
              {item.affected_count} upcoming{" "}
              {item.affected_count === 1 ? "visit" : "visits"} in scope. A
              suspension stops new bookings and flags existing visits for clinic
              follow-up.
            </p>
            {actions.length ? (
              actions.map((action) =>
                action === "claim" ? (
                  <Decision key={action} item={item} action={action} />
                ) : (
                  <details key={action} className="gov-details">
                    <summary>{labels[action]}</summary>
                    <Decision item={item} action={action} />
                  </details>
                ),
              )
            ) : (
              <p className="gov-muted">
                {item.status === "under_review"
                  ? "The assigned reviewer is working on this case."
                  : "The next step is with the submitting practice."}
              </p>
            )}
          </section>
        </aside>
      </div>
    </AdminPage>
  );
}
