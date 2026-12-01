export type BillingStatus =
  | "trial"
  | "active"
  | "past_due"
  | "grace"
  | "expired"
  | "cancelled"
  | "suspended";
export const billingStatusLabels: Record<BillingStatus, string> = {
  trial: "Trial",
  active: "Active",
  past_due: "Past due",
  grace: "Grace period",
  expired: "Expired",
  cancelled: "Cancelled",
  suspended: "Suspended",
};
export type Plan = {
  id: string;
  code: string;
  version: number;
  name: string;
  amount_cents: number | null;
  currency: string;
  seat_limit: number | null;
  branch_limit: number | null;
  reception_enabled: boolean;
};
export type Subscription = {
  plan_version: string;
  name: string;
  code: string;
  status: BillingStatus;
  revision: number;
  period_start: Date;
  period_end: Date | null;
  next_plan_version: string | null;
  next_name: string | null;
  next_start: Date | null;
  next_end: Date | null;
  cancel_at_end: boolean;
  seat_limit: number | null;
  branch_limit: number | null;
  amount_cents: number | null;
  reception_enabled: boolean;
};
export type Invoice = {
  number: string;
  workspace_id: string;
  request_key: string;
  plan_version: string;
  issued_by: string;
  bill_to: string;
  issued_at: Date;
  due_at: Date;
  total_cents: number;
  currency: string;
  status: "open" | "paid" | "void";
};
export type Proof = {
  id: string;
  workspace_id: string;
  invoice_number: string;
  submitted_at: Date;
  method: "bank" | "mobile";
  payment_reference: string;
  amount_cents: number;
  currency: string;
  status: "pending" | "exception" | "verified";
  reason: string | null;
};
export type Receipt = {
  number: string;
  invoice_number: string;
  issued_at: Date;
  method: "bank" | "mobile";
  payment_reference: string;
  amount_cents: number;
  currency: string;
  covers_from: Date;
  covers_until: Date;
};
export type InvoiceItem = {
  description: string;
  quantity: number;
  unit_cents: number;
};
export const proofLabels = {
  pending: "Awaiting verification",
  exception: "Needs correction",
  verified: "Verified",
};
export const methodLabels = { bank: "Bank transfer", mobile: "Mobile money" };
export const exceptionLabels: Record<string, string> = {
  amount_currency:
    "The submitted amount or currency differs from this invoice.",
  statement_mismatch:
    "The statement details differed from the submitted payment. Check the transfer and submit corrected details.",
  reference_used:
    "Finance could not apply this payment reference. Check the reference before resubmitting.",
};
export function billMoney(cents: number, currency = "USD") {
  return (
    currency +
    " " +
    (cents / 100).toLocaleString("en-GB", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })
  );
}
export function billDate(date: Date) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Harare",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}
export function billTime(date: Date) {
  return (
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Africa/Harare",
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).format(date) + " CAT"
  );
}
export function invoiceLabel(
  invoice: Invoice,
  proof?: Pick<Proof, "status"> | null,
) {
  if (invoice.status === "paid") return "Paid";
  if (invoice.status === "void") return "Withdrawn";
  return proof?.status === "pending"
    ? "Awaiting verification"
    : proof?.status === "exception"
      ? "Needs correction"
      : "Awaiting payment";
}
