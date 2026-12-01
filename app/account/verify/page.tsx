import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { PatientFrame } from "@/components/booking/patient-frame";
import { WorkspaceGate } from "@/components/booking/workspace-gate";
import { InviteField } from "@/components/booking/invite-field";
import { Button, Notice } from "@/components/ui/foundations";
import {
  patientDestination,
  sessionActor,
  checkRole,
} from "@/lib/booking/session";
import { preferencesFor } from "@/lib/booking/patient-account";
import { identityMailMode } from "@/lib/booking/identity-mail";
import {
  requestVerification,
  confirmVerification,
} from "@/app/patient-actions";
export const metadata = {
  title: "Verify your email | MedBook",
  referrer: "same-origin" as const,
  robots: { index: false },
};
export default async function Verify({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; sent?: string; error?: string }>;
}) {
  const q = await searchParams,
    dest = patientDestination(q.next ?? "/account"),
    next = dest.startsWith("/account/verify") ? "/account" : dest;
  const actor = await sessionActor();
  if (!actor)
    return (
      <WorkspaceGate>
        <h1>Verify your clinic email</h1>
        <p>
          Use the verification code from your email, then sign in to continue.
        </p>
        <form className="access-form" action="/access/session" method="post">
          <input type="hidden" name="mode" value="verify-contact" />
          <input type="hidden" name="next" value={next} />
          <InviteField purpose="verify" />
          {q.error && (
            <Notice tone="danger" announce="alert">
              This code is invalid or has expired.
            </Notice>
          )}
          <Button type="submit">Verify email</Button>
        </form>
      </WorkspaceGate>
    );
  checkRole(actor, "patient");
  const prefs = await preferencesFor(actor);
  if (prefs.verified) redirect(next);
  const mode = identityMailMode((await headers()).get("host"));
  return (
    <PatientFrame actor={actor} section="Account">
      <div className="portal-wrap portal-narrow">
        <h1>Verify your email</h1>
        <p>
          {prefs.email
            ? "Confirm that you can receive mail at " + prefs.email + "."
            : "Your clinic can help you set up an account email."}
        </p>
        {q.sent === "1" && (
          <Notice>
            Check your account email for a link or verification code. It expires
            in 30 minutes.
          </Notice>
        )}
        {q.error && (
          <Notice tone="danger" announce="alert">
            This code is invalid or has expired. Request a fresh link.
          </Notice>
        )}
        {mode && prefs.email ? (
          <>
            <form action={requestVerification}>
              <input name="next" type="hidden" value={next} />
              <Button type="submit" variant="secondary">
                Send verification link
              </Button>
            </form>
            <form className="access-form" action={confirmVerification}>
              <input name="next" type="hidden" value={next} />
              <InviteField purpose="verify" />
              <Button type="submit">Verify and continue</Button>
            </form>
          </>
        ) : (
          <p>Contact your clinic to verify your account.</p>
        )}
      </div>
    </PatientFrame>
  );
}
