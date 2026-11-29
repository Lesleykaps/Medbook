import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { PatientVisits } from "@/components/booking/patient";
import { PatientFrame } from "@/components/booking/patient-frame";
import { requireRole } from "@/lib/booking/session";
import { visitsFor } from "@/lib/booking/store";
import { walletAvailabilityFor } from "@/lib/payments/service";
import "../patient-flow.css";

export const metadata = { title: "My appointments | MedBook Zimbabwe" };

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ ref?: string }>;
}) {
  const actor = await requireRole("patient", "/appointments");
  const [visits, params] = await Promise.all([visitsFor(actor), searchParams]);
  return (
    <PatientFrame actor={actor} section="My appointments">
      <div className="pf-page pf-visits">
        <header className="pf-visits-heading">
          <div>
            <p className="pf-account-name">{actor.name}</p>
            <h1>My appointments</h1>
          </div>
          {visits.length > 0 && (
            <Link className="pf-secondary" href="/doctors">
              Find a doctor <ArrowUpRight size={16} aria-hidden="true" />
            </Link>
          )}
        </header>
        <PatientVisits
          visits={visits}
          focus={params.ref}
          demo={actor.demo}
          asOf={new Date().toISOString()}
          wallets={walletAvailabilityFor(actor)}
        />
      </div>
    </PatientFrame>
  );
}
