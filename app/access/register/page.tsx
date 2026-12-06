import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { WorkspaceGate } from "@/components/booking/workspace-gate";
import { PatientRegistrationForm } from "@/components/booking/patient-registration-form";
import { guestRecoveryMail } from "@/lib/booking/guest-recovery";
import { sessionActor } from "@/lib/booking/session";
import { patientSignupMail } from "@/lib/booking/patient-registration";
import { directoryMode } from "@/lib/discovery/context";
import {
  publicBookingChoice,
  publicBookingEnabled,
  publishedBookingTarget,
} from "@/lib/discovery/publications";

export const metadata = {
  title: "Continue as a guest | MedBook",
  robots: { index: false, follow: false },
};
export default async function Register({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const choice = publicBookingChoice((await searchParams).next);
  const host = (await headers()).get("host");
  const mail = patientSignupMail(host);
  const mode = await directoryMode();
  if (!choice || !mail || !publicBookingEnabled(mode)) notFound();
  const booking = await publishedBookingTarget(
    mode,
    choice.clinic,
    choice.slug,
  );
  if (!booking) notFound();
  if (await sessionActor()) redirect(choice.path);
  return (
    <WorkspaceGate>
      <h1>Continue as a guest</h1>
      <p>
        Book with {booking.doctor} at {booking.clinic} without creating an account.
        If you choose to create an account, we’ll ask you to verify your email.
      </p>
      {guestRecoveryMail(host) && (
        <p>To find a guest booking after signing out, enter an email you can access and save the booking reference shown after you book.</p>
      )}
      <PatientRegistrationForm
        next={choice.path}
        preview={mail.mode === "preview"}
      />
    </WorkspaceGate>
  );
}
