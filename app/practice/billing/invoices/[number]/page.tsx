import Link from "next/link";
import { randomUUID } from "node:crypto";
import { notFound } from "next/navigation";
import { requirePractice } from "@/lib/booking/session";
import { BillingAccessError } from "@/lib/billing/access";
import { invoiceDocument } from "@/lib/billing/read";
import {
  billMoney,
  billDate,
  billTime,
  invoiceLabel,
  proofLabels,
  exceptionLabels,
  methodLabels,
} from "@/lib/billing/types";
import {
  BillingContext,
  BillingStatus,
  DocumentBrand,
  PaymentInputs,
} from "@/components/booking/billing-presentations";
import {
  BillingForm,
  PrintBillingDocument,
} from "@/components/booking/billing-form";
export const metadata = { title: "Subscription invoice | MedBook Pro" };
export default async function InvoicePage({
  params,
}: {
  params: Promise<{ number: string }>;
}) {
  const { number } = await params;
  const path = "/practice/billing/invoices/" + encodeURIComponent(number);
  const actor = await requirePractice(path, true);
  const doc = await invoiceDocument(actor, number).catch((e) => {
    if (e instanceof BillingAccessError) notFound();
    throw e;
  });
  if (!doc) notFound();
  const { invoice: i, items, proofs, receipt } = doc,
    last = proofs[0];
  const status = invoiceLabel(i, last);
  return (
    <div className="practice-page billing-page">
      <div className="billing-actions">
        <Link href="/practice/billing">Subscription and billing</Link>
        <PrintBillingDocument label="Print invoice" />
      </div>
      <article className="billing-paper">
        <header className="practice-heading">
          <div>
            <DocumentBrand />
            <BillingContext />
            <h1>Subscription invoice</h1>
            <p>{i.number}</p>
          </div>
          <BillingStatus
            label={status}
            tone={
              i.status === "paid"
                ? "success"
                : last?.status === "exception"
                  ? "danger"
                  : "neutral"
            }
          />
        </header>
        <dl className="billing-summary">
          <div>
            <dt>Billed to</dt>
            <dd>{i.bill_to}</dd>
          </div>
          <div>
            <dt>Issued</dt>
            <dd>{billDate(i.issued_at)}</dd>
          </div>
          <div>
            <dt>Due</dt>
            <dd>{billDate(i.due_at)}</dd>
          </div>
        </dl>
        <table className="billing-table">
          <caption className="sr-only">Subscription invoice items</caption>
          <thead>
            <tr>
              <th>Item</th>
              <th>Quantity</th>
              <th>Amount</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item, idx) => (
              <tr key={idx}>
                <td data-label="Item">{item.description}</td>
                <td data-label="Quantity">{item.quantity}</td>
                <td data-label="Amount">
                  {billMoney(item.unit_cents * item.quantity, i.currency)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <dl className="billing-summary">
          <div>
            <dt>Invoice total</dt>
            <dd>{billMoney(i.total_cents, i.currency)}</dd>
          </div>
          <div>
            <dt>Balance due</dt>
            <dd>
              {billMoney(i.status === "open" ? i.total_cents : 0, i.currency)}
            </dd>
          </div>
        </dl>
        {receipt && (
          <p>
            <Link className="practice-control" href={path + "/receipt"}>
              View receipt
            </Link>
          </p>
        )}
      </article>
      {!!proofs.length && (
        <section className="billing-section">
          <h2>Payment submissions</h2>
          <ul className="billing-usage">
            {proofs.map((p) => (
              <li key={p.id}>
                <div>
                  <strong>{proofLabels[p.status]}</strong>
                  <p>
                    {methodLabels[p.method]} · {p.payment_reference}
                  </p>
                  {p.reason && <p>{exceptionLabels[p.reason]}</p>}
                </div>
                <div>
                  <strong>{billMoney(p.amount_cents, p.currency)}</strong>
                  <p>{billTime(p.submitted_at)}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
      {i.status === "open" &&
        (last?.status === "pending" ? (
          <section className="billing-section">
            <h2>Finance review</h2>
            <p>
              Finance will compare the submitted reference, amount and currency
              with its transfer statement. The receipt appears here after
              verification.
            </p>
            <form method="get" action={path}>
              <button className="practice-control">
                Refresh payment status
              </button>
            </form>
          </section>
        ) : (
          <section className="billing-section">
            <h2>Record a transfer</h2>
            <p>
              Enter the reference from the bank or mobile-money transfer.
              Finance checks it before applying payment to this invoice.
            </p>
            <BillingForm
              op="proof"
              key={last?.id ?? "new"}
              values={{ invoice: number, key: randomUUID() }}
              label="Submit payment details"
            >
              <label>
                Payment method
                <select name="method" defaultValue="bank">
                  <option value="bank">Bank transfer</option>
                  <option value="mobile">Mobile money</option>
                </select>
              </label>
              <PaymentInputs />
            </BillingForm>
            <details>
              <summary>Withdraw invoice</summary>
              <BillingForm
                op="withdraw"
                values={{ invoice: number }}
                label="Withdraw this invoice"
                secondary
              >
                <label>
                  <input type="checkbox" name="confirm" required />
                  Withdraw this unpaid invoice and retain its history.
                </label>
              </BillingForm>
            </details>
          </section>
        ))}
    </div>
  );
}
