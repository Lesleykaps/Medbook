import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePatientPage } from "@/lib/booking/session";
import { platformEnabled } from "@/lib/platform/operations";
import { PatientFrame } from "@/components/booking/patient-frame";
import { SupportRequest } from "@/components/platform/support-request";
import "@/app/platform/platform.css";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Help and complaints | MedBook",
  robots: { index: false, follow: false },
};
export default async function Page() {
  const actor = await requirePatientPage("/account/support");
  if (actor.demo) notFound();
  if (!platformEnabled())
    return (
      <PatientFrame actor={actor} section="Account">
        <div className="portal-wrap">
          <header className="portal-heading">
            <h1>Contact your clinic</h1>
            <p>
              Your practice handles support directly. Use the contact details
              supplied by your clinic and have your appointment reference ready.
            </p>
          </header>
          <Link className="portal-text" href="/appointments">
            Find my appointment reference
          </Link>
        </div>
      </PatientFrame>
    );
  return (
    <PatientFrame actor={actor} section="Account">
      <div className="portal-wrap">
        <SupportRequest actor={actor} />
      </div>
    </PatientFrame>
  );
}
