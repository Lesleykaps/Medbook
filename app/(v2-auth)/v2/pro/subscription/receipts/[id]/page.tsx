import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthCard } from "@/components/v2/auth-card";
import { practitionerReceipt, SubscriptionError } from "@/lib/v2/subscription";
import { authTransaction } from "@/lib/v2/runtime";

export const dynamic = "force-dynamic";
const when = (date: Date) => new Intl.DateTimeFormat("en-ZW",{dateStyle:"long",timeZone:"Africa/Harare"}).format(date);
export default async function Receipt({params}:{params:Promise<{id:string}>}) {
  const token = (await cookies()).get("medbook_v2_session")?.value;
  if (!token) redirect("/signin");
  const { id } = await params;
  let item;
  try { item = await authTransaction(c => practitionerReceipt(c,token,id)); }
  catch (error) { if (error instanceof SubscriptionError) redirect("/v2/pro/subscription"); throw error; }
  return <AuthCard eyebrow="Verified MedBook payment" title={`Receipt ${item.receipt_number}`} description="Issued only after an authorised administrator verified the payment.">
    <div className="v2-review-summary"><p><strong>Practitioner:</strong> {item.public_name}</p>
      <p><strong>Invoice:</strong> {item.invoice_number}</p><p><strong>Payment reference:</strong> {item.payment_reference}</p>
      <p><strong>Amount verified:</strong> {item.currency} {(item.amount_minor/100).toFixed(2)}</p>
      <p><strong>Coverage:</strong> {when(item.period_starts_at)} to {when(item.period_ends_at)}</p>
      <p><strong>Receipt issued:</strong> {when(item.issued_at)}</p></div>
    <p><Link href="/v2/pro/subscription">← Subscription</Link></p>
  </AuthCard>;
}
