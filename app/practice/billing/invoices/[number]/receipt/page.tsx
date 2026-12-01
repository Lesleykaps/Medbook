import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePractice } from "@/lib/booking/session";
import { BillingAccessError } from "@/lib/billing/access";
import { invoiceDocument } from "@/lib/billing/read";
import { billMoney, billTime, methodLabels } from "@/lib/billing/types";
import {
  BillingContext,
  BillingStatus,
  DocumentBrand,
} from "@/components/booking/billing-presentations";
import { PrintBillingDocument } from "@/components/booking/billing-form";
export const metadata = { title: "Payment receipt | MedBook Pro" };
export default async function ReceiptPage({
  params,
}: {
  params: Promise<{ number: string }>;
}) {
  const { number } = await params,
    path = "/practice/billing/invoices/" + encodeURIComponent(number);
  const actor = await requirePractice(path + "/receipt", true);
  const doc = await invoiceDocument(actor, number).catch((e) => {
    if (e instanceof BillingAccessError) notFound();
    throw e;
  });
  if (!doc?.receipt) notFound();
  const r = doc.receipt;
  return (
    <div className="practice-page billing-page">
      <div className="billing-actions">
        <Link href={path}>Subscription invoice</Link>
        <PrintBillingDocument label="Print receipt" />
      </div>
      <article className="billing-paper">
        <header className="practice-heading">
          <div>
            <DocumentBrand />
            <BillingContext />
            <h1>Payment receipt</h1>
            <p>{r.number}</p>
          </div>
          <BillingStatus label="Verified" tone="success" />
        </header>
        <dl className="billing-summary">
          <div>
            <dt>Paid by</dt>
            <dd>{doc.invoice.bill_to}</dd>
          </div>
          <div>
            <dt>Invoice</dt>
            <dd>{number}</dd>
          </div>
          <div>
            <dt>Verified on</dt>
            <dd>{billTime(r.issued_at)}</dd>
          </div>
        </dl>
        <h2>Payment details</h2>
        <dl className="billing-summary">
          <div>
            <dt>Amount received</dt>
            <dd>{billMoney(r.amount_cents, r.currency)}</dd>
          </div>
          <div>
            <dt>Method</dt>
            <dd>{methodLabels[r.method]}</dd>
          </div>
          <div>
            <dt>Transfer reference</dt>
            <dd>{r.payment_reference}</dd>
          </div>
        </dl>
        <h2>Subscription term</h2>
        <p>{doc.items[0]?.description}</p>
        <p>
          {billTime(r.covers_from)} to {billTime(r.covers_until)}
        </p>
      </article>
    </div>
  );
}
