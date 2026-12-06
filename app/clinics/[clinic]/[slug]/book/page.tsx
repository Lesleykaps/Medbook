import Link from "next/link";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { PatientFrame } from "@/components/booking/patient-frame";
import { Button, Notice } from "@/components/ui/foundations";
import { GuestBookingForm } from "@/components/booking/guest-booking-form";
import { preferencesFor } from "@/lib/booking/patient-account";
import { patientSignupMail } from "@/lib/booking/patient-registration";
import {
  clinicUrl,
  directoryOrigin,
  directoryPage,
  directoryQuery,
  directoryUrl,
  searchFields,
  type SearchParams,
} from "@/lib/booking/search";
import { clinicDate } from "@/lib/booking/types";
import { checkRole, sessionActor } from "@/lib/booking/session";
import { directoryMode, publicListings } from "@/lib/discovery/context";
import { publicBookingEnabled, publishedBookingTarget } from "@/lib/discovery/publications";

export const metadata = {
  title: "Book a clinic visit | MedBook Zimbabwe",
  robots: { index: false },
};

export default async function PublicBooking({
  params,
  searchParams,
}: {
  params: Promise<{ clinic: string; slug: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const [{ clinic, slug }, query, actor, mode] = await Promise.all([
    params,
    searchParams,
    sessionActor(),
    directoryMode(),
  ]);
  const fields = searchFields(query),
    page = directoryPage(query.page);
  const from = directoryOrigin(query.from);
  const target = await publishedBookingTarget(
    mode,
    clinic,
    slug,
    actor?.workspace,
  );
  if (!target) notFound();
  const returnTo =
    clinicUrl(clinic, "public") +
    "/" +
    encodeURIComponent(slug) +
    "/book" +
    directoryQuery(fields, page, from);
  if (!publicBookingEnabled(mode) || !target.pilotOpen)
    return (
      <PatientFrame actor={actor} section="Clinics">
        <div className="market-wrap market-message">
          <h1>Online booking isn’t open yet</h1>
          <p>Contact {target.clinic} directly to ask about appointments.</p>
          <Link className="market-link" href={clinicUrl(clinic, "public")}>
            Back to clinic
          </Link>
        </div>
      </PatientFrame>
    );
  if (!actor) {
    const { profiles: [offering] } = await publicListings(clinic, slug);
    if (!offering) notFound();
    const verifiedEmail = patientSignupMail((await headers()).get("host"));
    const fee = new Intl.NumberFormat("en", {
      style: "currency", currency: offering.currency, currencyDisplay: "code",
    }).format(offering.fee_cents / 100);
    return (
      <PatientFrame actor={null} section="Clinics" review={mode === "review"}>
        <div className="dd-page dd-wrap dd-booking-page pf-page">
          <Link className="dd-back" href={clinicUrl(clinic, "public")}>
            Back to clinic
          </Link>
          <section className="guest-booking-card" aria-labelledby="guest-booking-title">
            <h1 id="guest-booking-title">Book an appointment with {target.doctor}</h1>
            <p>{target.clinic} · {offering.visit} · {offering.minutes} min · {fee}</p>
            <p>{offering.booking_mode === "request"
              ? "The clinic must accept your request before your visit is confirmed."
              : "Choose an available time and confirm your appointment online."}</p>
            {offering.next_open ? (
              <p>Next opening: {clinicDate(offering.next_open, {
                weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit",
              })} CAT. Times may change before you book.</p>
            ) : (
              <Notice tone="warning">No online times are available right now. Contact the clinic or check again later.</Notice>
            )}
            {offering.next_open && <GuestBookingForm next={returnTo} />}
            {offering.next_open && verifiedEmail && (
              <Link className="market-link" href={"/access/register?next=" + encodeURIComponent(returnTo)}>
                Continue with a verified email instead
              </Link>
            )}
          </section>
        </div>
      </PatientFrame>
    );
  }
  checkRole(actor, "patient", returnTo);
  if (target.private_slug)
    redirect(directoryUrl(fields, page, target.private_slug, true, from));
  const preferences = !actor.demo ? await preferencesFor(actor) : null;
  const canJoin = !actor.demo && !preferences?.guest && process.env.MEDBOOK_PATIENT_SIGNUP === "1";
  const verified = canJoin && Boolean(preferences?.verified);
  return (
    <PatientFrame actor={actor} section="Clinics" review={mode === "review"}>
      <div className="market-wrap market-message">
        {canJoin ? (
          <>
            <h1>Book at {target.clinic}</h1>
            <p>
              Continue as {actor.name} to choose a time with {target.doctor}.
              This clinic will have its own record of your visit.
            </p>
            {query.clinic === "unavailable" && (
              <Notice tone="danger" announce="alert">
                We couldn’t open this clinic account. Check your sign-in details
                or contact the clinic.
              </Notice>
            )}
            {verified ? (
              <form action="/access/session" method="post">
                <input type="hidden" name="mode" value="join-clinic" />
                <input type="hidden" name="next" value={returnTo} />
                <Button type="submit">Continue to booking</Button>
              </form>
            ) : (
              <Link
                className="market-cta"
                href={"/account/verify?next=" + encodeURIComponent(returnTo)}
              >
                Verify email to continue
              </Link>
            )}
            <Link className="market-link" href="/appointments">
              Back to my appointments
            </Link>
          </>
        ) : (
          <>
            <h1>This visit needs a {target.clinic} account</h1>
            <p>
              Your current patient account belongs to another clinic. Use your
              clinic’s directory to choose a visit available to this account.
            </p>
            <Link className="market-cta" href="/doctors">
              Find a doctor in my clinic
            </Link>{" "}
            <Link
              className="market-link"
              href={"/access?next=" + encodeURIComponent(returnTo)}
            >
              Sign in with another clinic account
            </Link>
          </>
        )}
      </div>
    </PatientFrame>
  );
}
