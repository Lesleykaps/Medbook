import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { PatientFrame } from "@/components/booking/patient-frame";
import { Button, Notice } from "@/components/ui/foundations";
import { GuestBookingForm } from "@/components/booking/guest-booking-form";
import { preferencesFor } from "@/lib/booking/patient-account";
import {
  clinicUrl,
  directoryOrigin,
  directoryPage,
  directoryQuery,
  directoryUrl,
  searchFields,
  type SearchParams,
} from "@/lib/booking/search";
import { checkRole, sessionActor } from "@/lib/booking/session";
import { directoryMode } from "@/lib/discovery/context";
import { publishedBookingTarget } from "@/lib/discovery/publications";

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
  if (!actor)
    return (
      <PatientFrame actor={null} section="Clinics" review={mode === "review"}>
        <div className="dd-page dd-wrap dd-booking-page pf-page">
          <Link className="dd-back" href={clinicUrl(clinic, "public")}>
            Back to profile
          </Link>
          <section className="guest-booking-card" aria-labelledby="guest-booking-title">
            <p className="guest-booking-kicker">Book your appointment</p>
            <h1 id="guest-booking-title">Choose a time with {target.doctor}</h1>
            <p>
              {target.clinic}. Enter your details and continue directly to the
              available appointment times. You do not need an account.
            </p>
            <GuestBookingForm next={returnTo} />
          </section>
        </div>
      </PatientFrame>
    );
  checkRole(actor, "patient", returnTo);
  if (target.private_slug)
    redirect(directoryUrl(fields, page, target.private_slug, true, from));
  const preferences = !actor.demo ? await preferencesFor(actor) : null;
  const canJoin = !actor.demo && (process.env.MEDBOOK_PATIENT_SIGNUP === "1" || preferences?.guest);
  const verified = canJoin && Boolean(preferences?.verified || preferences?.guest);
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
