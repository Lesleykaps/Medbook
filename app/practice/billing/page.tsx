import Link from "next/link";
import { randomUUID } from "node:crypto";
import { notFound } from "next/navigation";
import { BillingForm } from "@/components/booking/billing-form";
import {
  BillingContext,
  BillingStatus,
  Pager,
} from "@/components/booking/billing-presentations";
import { requirePractice } from "@/lib/booking/session";
import {
  BillingAccessError,
  manualInvoicesEnabled,
} from "@/lib/billing/access";
import { accountBilling, pageNumber } from "@/lib/billing/read";
import {
  billingStatusLabels,
  billMoney,
  billDate,
  billTime,
  invoiceLabel,
  type Subscription,
} from "@/lib/billing/types";

function TermNotice({ sub }: { sub: Subscription }) {
  if (
    sub.status === "suspended" ||
    sub.status === "cancelled" ||
    sub.status === "expired"
  )
    return (
      <p className="practice-notice">
        Practice expansion is paused. Staff can still manage existing visits,
        cancel appointments and export the diary.
      </p>
    );
  if ((sub.status === "grace" || sub.status === "past_due") && sub.period_end)
    return (
      <p className="practice-notice">
        The paid or trial term has ended. Renew by{" "}
        {billTime(new Date(sub.period_end.getTime() + 7 * 86400000))} to keep
        adding staff, services and branches.
      </p>
    );
  if (sub.cancel_at_end)
    return (
      <p className="practice-notice">
        Cancellation takes effect at{" "}
        {billTime((sub.next_end ?? sub.period_end)!)}. Existing visits stay
        accessible.
      </p>
    );
  if (sub.next_start)
    return (
      <p className="practice-notice">
        {sub.next_name} starts {billTime(sub.next_start)}.{" "}
        {sub.next_end
          ? "That term is already paid."
          : "Current staff and branches stay on record. New capacity follows the Basic limits."}
      </p>
    );
  return null;
}
export default async function Billing({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const params = await searchParams,
    page = pageNumber(params.page);
  const actor = await requirePractice("/practice/billing", true, params);
  const data = await accountBilling(actor, page).catch((e) => {
    if (e instanceof BillingAccessError) notFound();
    throw e;
  });
  const { subscription: sub, usage, plans, invoices, open } = data;
  const paid = plans.filter(
    (p) => p.amount_cents !== null && p.amount_cents > 0,
  );
  const trial = plans.find((p) => p.code === "clinic");
  const basic = plans.find((p) => p.code === "basic");
  const hasScheduledFree = !!sub?.next_plan_version && sub.next_end === null;
  return (
    <div className="practice-page billing-page">
      <header className="practice-heading">
        <div>
          <BillingContext />
          <h1>Subscription and billing</h1>
        </div>
        {open && (
          <Link
            className="practice-control"
            href={"/practice/billing/invoices/" + open}
          >
            Open current invoice
          </Link>
        )}
      </header>
      {sub ? (
        <section className="billing-overview" aria-label="Current subscription">
          <div className="billing-plan">
            <p>Current plan</p>
            <h2>{sub.name}</h2>
            <BillingStatus
              label={billingStatusLabels[sub.status]}
              tone={
                sub.status === "active"
                  ? "success"
                  : ["trial", "past_due", "grace"].includes(sub.status)
                    ? "warning"
                    : "danger"
              }
            />
          </div>
          <dl className="billing-summary">
            <div>
              <dt>Monthly price</dt>
              <dd>
                {sub.amount_cents === null
                  ? "By agreement"
                  : billMoney(sub.amount_cents)}
              </dd>
            </div>
            <div>
              <dt>
                {sub.status === "trial" ? "Trial ends" : "Current term ends"}
              </dt>
              <dd>{sub.period_end ? billTime(sub.period_end) : "Ongoing"}</dd>
            </div>
            <div>
              <dt>Collection</dt>
              <dd>{sub.code === "basic" ? "Free plan" : "Manual invoice"}</dd>
            </div>
          </dl>
          <TermNotice sub={sub} />
        </section>
      ) : (
        <section className="billing-section">
          <h2>Start a practice trial</h2>
          <p>
            Try Clinic for 14 days with up to {trial?.seat_limit} practitioners
            and {trial?.branch_limit} branches. Continuing on a paid plan
            requires a manual invoice and a verified transfer.
          </p>
          {manualInvoicesEnabled() ? (
            <BillingForm op="enroll" label="Start Clinic trial">
              <label>
                Practice billing name
                <input
                  name="billing_name"
                  defaultValue={data.name ?? ""}
                  required
                  maxLength={120}
                />
              </label>
            </BillingForm>
          ) : (
            <p className="practice-notice">New billing enrollment is paused.</p>
          )}
        </section>
      )}
      <section className="billing-section" aria-labelledby="billing-usage">
        <h2 id="billing-usage">Practice usage</h2>
        <ul className="billing-usage">
          <li>
            <span>Practitioner seats</span>
            <strong>
              {usage.seats}
              {sub?.seat_limit != null ? " of " + sub.seat_limit : ""}
            </strong>
          </li>
          <li>
            <span>Branches</span>
            <strong>
              {usage.branches}
              {sub?.branch_limit != null ? " of " + sub.branch_limit : ""}
            </strong>
          </li>
          <li>
            <span>Accepted emails this month</span>
            <strong>{usage.emails}</strong>
          </li>
        </ul>
        {sub &&
          ((sub.seat_limit !== null && usage.seats >= sub.seat_limit) ||
            (sub.branch_limit !== null &&
              usage.branches >= sub.branch_limit)) && (
            <p className="practice-notice">
              At or above an included limit, existing staff and branches keep
              access. Adding capacity requires room on the plan.
            </p>
          )}
        <p>
          Seats include active practitioners and open invitations. Email usage
          counts provider-accepted booking emails first attempted this calendar
          month. Booking messages carry no extra charge in this pilot.
        </p>
      </section>
      <section className="billing-section" aria-labelledby="invoice-history">
        <h2 id="invoice-history">Invoice history</h2>
        {invoices.length ? (
          <table className="billing-table">
            <caption className="sr-only">
              Practice subscription invoices
            </caption>
            <thead>
              <tr>
                <th>Invoice</th>
                <th>Issued</th>
                <th>Status</th>
                <th>Amount</th>
              </tr>
            </thead>
            <tbody>
              {invoices.map((i) => (
                <tr key={i.number}>
                  <td data-label="Invoice">
                    <Link href={"/practice/billing/invoices/" + i.number}>
                      {i.number}
                    </Link>
                  </td>
                  <td data-label="Issued">{billDate(i.issued_at)}</td>
                  <td data-label="Status">
                    {invoiceLabel(
                      i,
                      i.proof_status ? { status: i.proof_status } : null,
                    )}
                  </td>
                  <td data-label="Amount">
                    {billMoney(i.total_cents, i.currency)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p>
            {page === 1
              ? "Issued invoices and verified receipts will appear here."
              : "There are no invoices on this page."}
          </p>
        )}
        <Pager path="/practice/billing" page={page} more={data.more} />
      </section>
      {sub && (
        <section className="billing-section" aria-labelledby="next-term">
          <h2 id="next-term">Next billing term</h2>
          <p>
            Each invoice covers one calendar month. A verified transfer starts
            paid access during a trial or after expiry. An early renewal begins
            when the current paid term ends.
          </p>
          <p>
            After an unpaid term ends, the practice has two days past due and
            five further days of grace. New practice capacity then pauses.
            Existing visits and diary exports stay accessible.
          </p>
          {open ? null : !manualInvoicesEnabled() ? (
            <p>New invoice issuance is paused.</p>
          ) : sub.status === "suspended" ? (
            <p>
              Invoice requests resume when finance restores this subscription.
            </p>
          ) : sub.next_plan_version ||
            (sub.cancel_at_end && sub.status !== "cancelled") ? (
            <p>
              Your scheduled change appears in the current subscription above.
            </p>
          ) : (
            <BillingForm
              op="invoice"
              values={{ key: randomUUID() }}
              label="Request invoice"
            >
              <label>
                Plan for invoice
                <select
                  name="plan"
                  defaultValue={
                    paid.some((p) => p.id === sub.plan_version)
                      ? sub.plan_version
                      : paid[0]?.id
                  }
                >
                  {paid.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} · {billMoney(p.amount_cents!)} / month
                    </option>
                  ))}
                </select>
              </label>
              <div>
                {paid.map((p) => (
                  <p key={p.id}>
                    {p.name} includes up to {p.seat_limit} practitioner{" "}
                    {p.seat_limit === 1 ? "seat" : "seats"} and {p.branch_limit}{" "}
                    {p.branch_limit === 1 ? "branch" : "branches"}
                    {p.reception_enabled ? ", with reception access" : ""}.
                  </p>
                ))}
                <p>
                  Plan changes apply when the new term starts. Each purchase is
                  for a full month, with no automatic charge, mid-term credit or
                  prorated refund.
                </p>
              </div>
              <label>
                <input type="checkbox" name="confirm" />I accept the capacity
                limits if this plan is smaller than my practice.
              </label>
            </BillingForm>
          )}
        </section>
      )}
      {sub && !open && sub.status !== "suspended" && (
        <section className="billing-section">
          <h2>Plan changes</h2>
          {hasScheduledFree ||
          (sub.cancel_at_end && sub.status !== "cancelled") ? (
            <BillingForm
              op="resume"
              values={{ revision: sub.revision }}
              label="Undo pending change"
              secondary
            >
              <label>
                <input type="checkbox" name="confirm" required />
                Keep the current subscription terms.
              </label>
            </BillingForm>
          ) : (
            <>
              {!sub.next_plan_version && sub.code !== "basic" && basic && (
                <details>
                  <summary>Move to Basic</summary>
                  <p>
                    Basic includes {basic.seat_limit} practitioner{" "}
                    {basic.seat_limit === 1 ? "seat" : "seats"} and{" "}
                    {basic.branch_limit}{" "}
                    {basic.branch_limit === 1 ? "branch" : "branches"}. Existing
                    accounts and bookings stay in place. New staff invitations
                    follow the Basic limits. Basic starts at the end of your
                    current term, or immediately if it has ended.
                  </p>
                  <BillingForm
                    op="basic"
                    values={{ revision: sub.revision }}
                    label="Switch to Basic at period end"
                    secondary
                  >
                    <label>
                      <input type="checkbox" name="confirm" required />I
                      understand the limits
                    </label>
                  </BillingForm>
                </details>
              )}
              {sub.period_end &&
                !sub.cancel_at_end &&
                !["expired", "cancelled", "grace", "past_due"].includes(
                  sub.status,
                ) && (
                  <details>
                    <summary>Cancel subscription</summary>
                    <p>
                      Access continues until{" "}
                      {billTime(sub.next_end ?? sub.period_end)}. Existing visit
                      management and diary exports remain available after
                      cancellation.
                    </p>
                    <BillingForm
                      op="cancel"
                      values={{ revision: sub.revision }}
                      label="Cancel at term end"
                      secondary
                    >
                      <label>
                        <input type="checkbox" name="confirm" required />I
                        confirm cancellation at the end of the term.
                      </label>
                    </BillingForm>
                  </details>
                )}
              {sub.code === "basic" && !sub.next_plan_version && (
                <p>Your free plan has no monthly payment.</p>
              )}
            </>
          )}
        </section>
      )}
    </div>
  );
}
