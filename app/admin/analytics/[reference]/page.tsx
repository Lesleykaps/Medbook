import Link from "next/link";
import { notFound } from "next/navigation";
import { ConsultationStatement } from "@/components/booking/consultation-statement";
import { requireRole } from "@/lib/booking/session";
import { visitsFor } from "@/lib/booking/store";
import { ledgerEnabled } from "@/lib/practice/consultation-ledger";
export const metadata = { title: "Clinic payment record | MedBook Pro" };
export default async function Ledger({
  params,
  searchParams,
}: {
  params: Promise<{ reference: string }>;
  searchParams: Promise<{ payment?: string }>;
}) {
  const actor = await requireRole("admin");
  const { reference } = await params;
  if (!ledgerEnabled()) notFound();
  const [visit] = await visitsFor(actor, reference);
  if (!visit || visit.payment_method !== "clinic") notFound();
  return (
    <div className="portal-wrap">
      <Link className="portal-text" href="/admin/analytics">
        Practice reports
      </Link>
      <header className="portal-heading">
        <h1>{visit.reference}</h1>
        <p>
          {visit.patient} · {visit.currency}{" "}
          {(visit.amount_cents / 100).toFixed(2)}
        </p>
      </header>
      <ConsultationStatement
        actor={actor}
        reference={reference}
        result={(await searchParams).payment}
      />
    </div>
  );
}
