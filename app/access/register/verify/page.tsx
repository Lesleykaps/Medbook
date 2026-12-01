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
      <h1>Finish your patient account</h1>
      <p>
        Add the name your clinic will see and a password for your next visit.
        Your email link remembers the doctor you chose.
      </p>
      <PatientRegistrationForm verify />
    </WorkspaceGate>
  );
}
