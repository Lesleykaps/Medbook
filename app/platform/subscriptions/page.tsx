import {
  AdminPage,
  Empty,
  GovDate,
  GovHeading,
  State,
  WorkspaceFilter,
} from "@/components/platform/workspace";
import { Confirm, GovForm } from "@/components/platform/form";
import { requireOperator } from "@/lib/platform/auth";
import { protectedRead } from "@/lib/platform/page-read";
import { financeRegister } from "@/lib/platform/finance";
import { billMoney } from "@/lib/billing/types";
import { human } from "@/lib/platform/operations";
export const metadata = { title: "Subscription reconciliation" };
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ workspace?: string }>;
}) {
  const path = "/platform/subscriptions",
    op = await requireOperator(path, "finance"),
    q = await searchParams,
    data = await protectedRead(path, financeRegister(op, q.workspace));
  const totals = [
    ["Invoiced", data.totals.invoiced],
    ["Collected", data.totals.collected],
    ["Outstanding", data.totals.outstanding],
  ];
  return (
    <AdminPage operator={op} path={path}>
      <GovHeading
        title="Subscription reconciliation"
        description="Verify practice subscription transfers against an independent bank or mobile-money statement."
      />
      <WorkspaceFilter model={data} />
      <section className="gov-panel">
        <h2>Subscription ledger</h2>
        <p>
          {data.status ? (
            <>
              {data.status.name} plan · <State value={data.status.status} />
            </>
          ) : (
            "This practice has no subscription."
          )}
        </p>
        <dl className="gov-facts">
          {totals.map(([k, v]) => (
            <div key={k}>
              <dt>{k} · all time</dt>
              <dd>{billMoney(Number(v))}</dd>
            </div>
          ))}
        </dl>
      </section>
      <section className="gov-panel">
        <h2>Transfer submissions</h2>
        {!data.linked && (
          <Empty>
            An independent ledger assignment is required to open transfer
            details for this practice.
          </Empty>
        )}
        {data.linked && data.proofs.length === 0 && (
          <Empty>No transfer details have been submitted.</Empty>
        )}
        {data.proofs.map((p) => (
          <article className="gov-details" key={p.id}>
            <div className="gov-row">
              <div>
                <h3>{p.invoice_number}</h3>
                <small>
                  <GovDate value={p.submitted_at} />
                </small>
              </div>
              <State value={p.status} />
            </div>
            <dl className="gov-facts">
              <div>
                <dt>Submitted amount</dt>
                <dd>{billMoney(p.amount_cents, p.currency)}</dd>
              </div>
              <div>
                <dt>Method</dt>
                <dd>
                  {p.method === "bank" ? "Bank transfer" : "Mobile money"}
                </dd>
              </div>
              <div>
                <dt>Submitted reference</dt>
                <dd>{p.payment_reference}</dd>
              </div>
            </dl>
            {p.reason && <p className="gov-muted">{human(p.reason)}</p>}
            {p.status === "pending" && data.linked && (
              <GovForm
                kind="finance"
                fields={{
                  action: "verify",
                  workspace: data.current.id,
                  id: p.id,
                  invoice: p.invoice_number,
                }}
                label="Verify payment"
              >
                <h3>Independent statement</h3>
                <div className="gov-fields">
                  <label>
                    Statement source
                    <select name="method" required defaultValue="">
                      <option value="" disabled>
                        Choose a source
                      </option>
                      <option value="bank">Bank transfer</option>
                      <option value="mobile">Mobile money</option>
                    </select>
                  </label>
                  <label>
                    Statement reference
                    <input name="reference" maxLength={64} required />
                  </label>
                  <label>
                    Statement amount
                    <input name="amount" inputMode="decimal" required />
                  </label>
                  <label>
                    Statement currency
                    <select name="currency" required defaultValue="">
                      <option value="" disabled>
                        Choose currency
                      </option>
                      <option>USD</option>
                      <option>ZWG</option>
                    </select>
                  </label>
                </div>
                <Confirm>
                  I checked the independent statement for this invoice.
                </Confirm>
              </GovForm>
            )}
          </article>
        ))}
        {data.more && (
          <p>Showing the first 100 transfers, with pending reviews first.</p>
        )}
      </section>
      {data.discrepancies.length > 0 && (
        <section className="gov-panel">
          <h2>Discrepancies on settled payments</h2>
          <ul>
            {data.discrepancies.map((d) => (
              <li key={d.id}>
                {d.invoice_number} · <GovDate value={d.occurred} />
              </li>
            ))}
          </ul>
        </section>
      )}
      {data.status && data.maySuspend && (
        <section className="gov-panel">
          <details className="gov-details">
            <summary>Subscription access adjustment</summary>
            <p>
              Changing subscription standing affects new practice capacity.
              Existing visits, cancellation and diary export remain available.
            </p>
            <GovForm
              kind="finance"
              fields={{
                workspace: data.current.id,
                action:
                  data.status.status === "suspended" ? "restore" : "suspend",
                revision: data.status.revision,
              }}
              label={
                data.status.status === "suspended"
                  ? "Restore subscription"
                  : "Suspend subscription"
              }
            >
              <label>
                Reason
                <select name="reason" required defaultValue="">
                  <option value="" disabled>
                    Choose a reason
                  </option>
                  {data.status.status === "suspended" ? (
                    <option value="review_completed">
                      Account review completed
                    </option>
                  ) : (
                    <option value="account_review">
                      Account review required
                    </option>
                  )}
                </select>
              </label>
              <Confirm>I reviewed the effect on this practice.</Confirm>
            </GovForm>
          </details>
        </section>
      )}
    </AdminPage>
  );
}
