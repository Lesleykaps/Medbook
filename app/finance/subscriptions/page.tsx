import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { SignedInAccount } from "@/components/booking/signed-in-account";
import { PrivatePageRefresh } from "@/components/booking/private-page-refresh";
import { WorkspaceChrome } from "@/components/ui/workspace-chrome";
import { BillingForm } from "@/components/booking/billing-form";
import {
  BillingContext,
  BillingStatus,
  Pager,
  PaymentInputs,
} from "@/components/booking/billing-presentations";
import { requirePractice } from "@/lib/booking/session";
import { BillingAccessError } from "@/lib/billing/access";
import { financeDesk, pageNumber } from "@/lib/billing/read";
import {
  billMoney,
  billTime,
  methodLabels,
  proofLabels,
} from "@/lib/billing/types";
import "@/app/practice/practice.css";
import "@/app/practice/billing/billing.css";
export const metadata = {
  title: "Payment reconciliation | MedBook Finance",
  robots: { index: false, follow: false },
};
export default async function Finance({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  if (process.env.MEDBOOK_PLATFORM_ENABLED === "1") redirect("/platform/subscriptions");
  const params = await searchParams,
    page = pageNumber(params.page),
    path = "/finance/subscriptions";
  const actor = await requirePractice(path, true, params);
  const data = await financeDesk(actor, page).catch((e) => {
    if (e instanceof BillingAccessError) notFound();
    throw e;
  });
  return (
    <WorkspaceChrome
      product="MedBook Admin"
      home={path}
      context="Subscription finance"
      roleLabel="Assigned reviewer"
      nav={
        <Link href={path} aria-current="page">
          Payment reconciliation
        </Link>
      }
      account={<SignedInAccount name={actor.name} />}
    >
      <PrivatePageRefresh />
      <div className="practice-page billing-page">
        <header className="practice-heading">
          <div>
            <BillingContext />
            <h1>Payment reconciliation</h1>
            <p>
              Check practice subscription transfers against the independent bank
              or mobile-money statement.
            </p>
          </div>
        </header>
        <section className="billing-section">
          <h2>Awaiting verification</h2>
          {data.pending.length === 0 && (
            <p>There are no pending transfers on this page.</p>
          )}
          {data.pending.map((p) => (
            <article className="billing-paper" key={p.id}>
              <header>
                <h3>{p.invoice_number}</h3>
                <p>{p.bill_to}</p>
              </header>
              <dl className="billing-summary">
                <div>
                  <dt>Invoice total</dt>
                  <dd>{billMoney(p.total_cents, p.invoice_currency)}</dd>
                </div>
                <div>
                  <dt>Reported payment</dt>
                  <dd>{billMoney(p.amount_cents, p.currency)}</dd>
                </div>
                <div>
                  <dt>Reported reference</dt>
                  <dd>{p.payment_reference}</dd>
                </div>
              </dl>
              <p>
                {methodLabels[p.method]} · Submitted {billTime(p.submitted_at)}
              </p>
              <BillingForm
                op="verify"
                values={{
                  workspace: p.workspace_id,
                  invoice: p.invoice_number,
                  proof: p.id,
                }}
                label="Verify payment"
              >
                <PaymentInputs statement />
              </BillingForm>
            </article>
          ))}
          <Pager path={path} page={page} more={data.more} />
        </section>
        <section className="billing-section">
          <h2>Recent decisions</h2>
          {data.recent.length ? (
            <table className="billing-table">
              <caption className="sr-only">
                Recent payment submissions with a decision
              </caption>
              <thead>
                <tr>
                  <th>Invoice</th>
                  <th>Practice</th>
                  <th>Submitted</th>
                  <th>Decision</th>
                </tr>
              </thead>
              <tbody>
                {data.recent.map((p) => (
                  <tr key={p.id}>
                    <td data-label="Invoice">{p.invoice_number}</td>
                    <td data-label="Practice">{p.bill_to}</td>
                    <td data-label="Submitted">
                      {billMoney(p.amount_cents, p.currency)}
                    </td>
                    <td data-label="Decision">
                      <BillingStatus
                        label={proofLabels[p.status]}
                        tone={p.status === "verified" ? "success" : "warning"}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p>Completed checks will appear here.</p>
          )}
        </section>
        {data.discrepancies.length > 0 && (
          <section className="billing-section">
            <h2>Discrepancies after settlement</h2>
            <p>
              Compare these later observations with the original verified
              receipts.
            </p>
            <ul className="billing-usage">
              {data.discrepancies.map((d) => (
                <li key={d.id}>
                  <strong>{d.invoice_number}</strong>
                  <span>
                    {billMoney(d.observed_cents, d.observed_currency)} ·{" "}
                    {billTime(d.recorded_at)}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
        {data.practices.some((p) => p.may_suspend && p.status) && (
          <section className="billing-section">
            <h2>Account review</h2>
            {data.practices
              .filter((p) => p.may_suspend && p.status)
              .map((p) => {
                const suspended = p.status === "suspended";
                return (
                  <details key={p.workspace_id}>
                    <summary>{p.name}</summary>
                    <p>
                      Suspension pauses new practice capacity and invoice
                      settlement. Existing appointment access and exports
                      continue.
                    </p>
                    <BillingForm
                      op={suspended ? "restore" : "suspend"}
                      values={{
                        workspace: p.workspace_id,
                        revision: p.revision ?? 0,
                      }}
                      label={
                        suspended
                          ? "Restore subscription"
                          : "Suspend subscription"
                      }
                      secondary
                    >
                      <label>
                        Reason for decision
                        <select name="reason" required defaultValue="">
                          <option value="">Choose reason</option>
                          <option
                            value={
                              suspended ? "review_completed" : "account_review"
                            }
                          >
                            {suspended
                              ? "Account review completed"
                              : "Account requires review"}
                          </option>
                        </select>
                      </label>
                      <label>
                        <input type="checkbox" name="confirm" required />I
                        confirm this account change.
                      </label>
                    </BillingForm>
                  </details>
                );
              })}
          </section>
        )}
      </div>
    </WorkspaceChrome>
  );
}
