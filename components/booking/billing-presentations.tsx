import Link from "next/link";
import { rehearsalBilling } from "@/lib/billing/access";
import Image from "next/image";
export function DocumentBrand() {
  return (
    <span className="billing-document-brand">
      <Image src="/brand/mark.svg" alt="" width={24} height={24} />
      MedBook Pro
    </span>
  );
}
export function BillingContext() {
  return rehearsalBilling() ? (
    <p className="billing-context">
      Local rehearsal · Fictional billing records
    </p>
  ) : null;
}
export function BillingStatus({
  label,
  tone = "neutral",
}: {
  label: string;
  tone?: "success" | "warning" | "danger" | "neutral";
}) {
  return (
    <span className="billing-status" data-tone={tone}>
      {label}
    </span>
  );
}
export function Pager({
  path,
  page,
  more,
}: {
  path: string;
  page: number;
  more: boolean;
}) {
  if (page === 1 && !more) return null;
  return (
    <nav className="billing-actions" aria-label="Billing pages">
      {page > 1 && (
        <Link className="practice-control" href={path + "?page=" + (page - 1)}>
          Previous page
        </Link>
      )}
      {more && (
        <Link className="practice-control" href={path + "?page=" + (page + 1)}>
          Next page
        </Link>
      )}
    </nav>
  );
}
export function PaymentInputs({ statement = false }: { statement?: boolean }) {
  return (
    <>
      {statement && (
        <label>
          Statement source
          <select name="method" required defaultValue="">
            <option value="">Choose statement</option>
            <option value="bank">Bank statement</option>
            <option value="mobile">Mobile-money statement</option>
          </select>
        </label>
      )}
      <label>
        {statement ? "Statement reference" : "Payment reference"}
        <input
          name="reference"
          required
          minLength={3}
          maxLength={64}
          autoComplete="off"
          spellCheck={false}
        />
      </label>
      <label>
        {statement ? "Statement amount" : "Amount sent"}
        <input
          name="amount"
          type="text"
          inputMode="decimal"
          required
          maxLength={10}
          placeholder="0.00"
        />
      </label>
      <label>
        {statement ? "Statement currency" : "Currency sent"}
        <select name="currency" required defaultValue={statement ? "" : "USD"}>
          {statement && <option value="">Choose currency</option>}
          <option>USD</option>
          <option>ZWG</option>
        </select>
      </label>
    </>
  );
}
