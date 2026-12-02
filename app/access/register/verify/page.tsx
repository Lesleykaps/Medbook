import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { WorkspaceGate } from "@/components/booking/workspace-gate";
import { PatientRegistrationForm } from "@/components/booking/patient-registration-form";
import { patientSignupMail } from "@/lib/booking/patient-registration";
import { sessionActor } from "@/lib/booking/session";
import { roleHome } from "@/lib/booking/types";
import { directoryMode } from "@/lib/discovery/context";

export const metadata = {
  title: "Verify your email | MedBook",
  robots: { index: false, follow: false },
  referrer: "no-referrer" as const,
};
export default async function VerifyRegistration() {
  if (
    !patientSignupMail((await headers()).get("host")) ||
    (await directoryMode()) === "off"
  )
    notFound();
  const actor = await sessionActor();
  if (actor) redirect(roleHome[actor.role]);
  return (
    <WorkspaceGate>
      <h1>Verify your booking email</h1>
      <p>
        Add the name your clinic will see. Leave the password blank to continue
        as a guest, or create one if you want to sign in again later. Your email
        link remembers the doctor you chose.
      </p>
      <PatientRegistrationForm verify />
    </WorkspaceGate>
  );
}
