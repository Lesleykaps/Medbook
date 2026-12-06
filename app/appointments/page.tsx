import { headers } from "next/headers";
import { guestRecoveryMail } from "@/lib/booking/guest-recovery";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { waitlistEnabled } from "@/lib/booking/waitlist";
import { PatientWaitlists } from "@/components/booking/waitlist";
import { PatientVisits } from "@/components/booking/patient";
import { PatientFrame } from "@/components/booking/patient-frame";
import { requirePatientPage } from "@/lib/booking/session";
import { visitsFor } from "@/lib/booking/store";
import { walletAvailabilityFor } from "@/lib/payments/service";
import { patientClinics } from "@/lib/booking/patient-clinics";
import { Button, Notice } from "@/components/ui/foundations";
import "../patient-flow.css";

export const metadata = {
  title: "My appointments | MedBook Zimbabwe",
  robots: { index: false },
};

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ ref?: string; clinic?: string; waitlist?:string }>;
}) {
  const params = await searchParams;
  const actor = await requirePatientPage(
    "/appointments" +
      (params.ref ? "?ref=" + encodeURIComponent(params.ref) : ""),
  );
  const [visits, clinics] = await Promise.all([
    visitsFor(actor),
    patientClinics(actor),
  ]);
  return (
    <PatientFrame actor={actor} section="My appointments">
      <div className="pf-page pf-visits portal-list">
        <header className="pf-visits-heading">
          <div>
            <Link className="portal-text" href="/patient">
              ← Patient overview
            </Link>
            <h1>My appointments</h1>
          </div>
          {visits.length > 0 && (
            <Link className="pf-secondary" href="/doctors">
              Find a doctor <ArrowUpRight size={16} aria-hidden="true" />
            </Link>
          )}
        </header>
        {params.clinic === "unavailable" && (
          <Notice tone="warning">
            This clinic is unavailable for your account. Choose one of your
            current clinics.
          </Notice>
        )}
        {clinics.length > 1 && (
          <form
            action="/access/session"
            method="post"
            className="patient-clinic-switch"
          >
            <input type="hidden" name="mode" value="switch-clinic" />
            <div className="ui-field">
              <label htmlFor="appointment-clinic">Appointments at</label>
              <select
                id="appointment-clinic"
                name="workspace"
                defaultValue={actor.workspace}
              >
                {clinics.map((clinic) => (
                  <option key={clinic.workspace} value={clinic.workspace}>
                    {clinic.name}
                  </option>
                ))}
              </select>
            </div>
            <Button type="submit" variant="secondary">
              View clinic appointments
            </Button>
          </form>
        )}
        {waitlistEnabled() && <PatientWaitlists actor={actor} result={params.waitlist}/>}
        <PatientVisits
          visits={visits}
          focus={params.ref}
          showGuestRecoveryHint={Boolean(params.ref && guestRecoveryMail((await headers()).get("host")))}
          demo={actor.demo}
          asOf={new Date().toISOString()}
          wallets={walletAvailabilityFor(actor)}
        />
      </div>
    </PatientFrame>
  );
}
