import Link from "next/link";
import { Suspense, type ComponentProps } from "react";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { WaitlistSignup } from "@/components/booking/waitlist";
import { waitlistEnabled } from "@/lib/booking/waitlist";
import { PatientBooking } from "@/components/booking/patient-checkout";
import { CheckoutHeading, CheckoutServiceSummary } from "@/components/booking/checkout-heading";
import { PatientFrame } from "@/components/booking/patient-frame";
import { requireRole } from "@/lib/booking/session";
import { checkoutOfferingFor, emailModeFor, slotsFor } from "@/lib/booking/store";
import { transaction } from "@/lib/booking/clinic-database";
import {
  directoryOrigin,
  directoryPage,
  directoryUrl,
  searchFields,
  type SearchParams,
} from "@/lib/booking/search";
import { preferencesFor } from "@/lib/booking/patient-account";
import { checkoutCalendar } from "@/lib/booking/checkout-calendar";
import { walletAvailabilityFor } from "@/lib/payments/service";

export const metadata = { title: "Book an appointment | MedBook Zimbabwe" };

type CheckoutProps = ComponentProps<typeof PatientBooking>;
async function CheckoutWithTimes({ times, ...props }: Omit<CheckoutProps, "days"> & {
  times: ReturnType<typeof slotsFor>;
}) {
  return <PatientBooking {...props} days={checkoutCalendar(await times)} />;
}

export default async function BookPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const fields = searchFields(query);
  const page = directoryPage(query.page);
  const from = directoryOrigin(query.from);
  const actor = await requireRole(
    "patient",
    directoryUrl(fields, page, slug, true, from),
  );
  const verifyRequired =
    !actor.demo && process.env.MEDBOOK_PATIENT_VERIFICATION === "required";
  const { offering, preferences } = await transaction(async (client) => {
    const offering = await checkoutOfferingFor(actor, slug, client);
    if (!offering) notFound();
    const preferences = await preferencesFor(actor, client);
    if (verifyRequired && !preferences.verified)
      redirect(
        "/account/verify?next=" +
          encodeURIComponent(directoryUrl(fields, page, slug, true, from)),
      );
    return { offering, preferences };
  });
  const times = slotsFor(actor, offering.doctorId, offering.serviceId);
  const opening = typeof query.opening === "string" ? query.opening : undefined;
  return (
    <PatientFrame actor={actor} section="Find a doctor">
      <div className="dd-page dd-wrap dd-booking-page pf-page">
        <Link
          className="dd-back"
          href={directoryUrl(fields, page, slug, false, from)}
        >
          <ArrowLeft size={16} aria-hidden="true" /> Back to profile
        </Link>
        <Suspense key={slug + "/" + (opening ?? "")} fallback={
          <div className="dd-book-form dd-loading-booking">
            <CheckoutHeading service={offering.service} />
            <div className="dd-checkout-grid">
              <section className="dd-book-fields" aria-label="Appointment details">
                <CheckoutServiceSummary service={offering.service} />
                <p role="status">Getting available times…</p>
              </section>
            </div>
          </div>
        }>
          <CheckoutWithTimes
            times={times}
            preferredSlot={opening}
            patientName={actor.name}
            policy={offering.policy}
            savedEmail={preferences.verified ? preferences.email : null}
            defaultEmail={preferences.email_by_default}
            verifiedOnly={verifyRequired}
            service={offering.service}
            wallets={walletAvailabilityFor(actor)}
            emailMode={emailModeFor(actor)}
            resultsHref={directoryUrl(fields, page)}
          />
        </Suspense>
        {waitlistEnabled() && <WaitlistSignup slug={slug}/>}
      </div>
    </PatientFrame>
  );
}
