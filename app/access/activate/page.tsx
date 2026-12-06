import { NativePostButton, NativePostForm } from "@/components/ui/native-post-form";
import Link from "next/link";
import { InviteField } from "@/components/booking/invite-field";
import { WorkspaceGate } from "@/components/booking/workspace-gate";
import { Notice, TextField } from "@/components/ui/foundations";
import {
  patientDestination,
  practiceDestination,
  receptionDestination,
} from "@/lib/booking/session";

export const metadata = {
  title: "Activate a staff invitation | MedBook",
  referrer: "same-origin" as const,
  robots: { index: false, follow: false },
};
export default async function ActivatePage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; next?: string }>;
}) {
  const { error, next } = await searchParams;
  const destination =
    practiceDestination(next ?? null) ??
    receptionDestination(next ?? null) ??
    patientDestination(next ?? "/patient");
  return (
    <WorkspaceGate>
      <h1>Activate a staff invitation</h1>
      <p>
        A clinic administrator creates this invitation from the private Staff
        workspace for a practitioner, receptionist or practice manager. Open the
        emailed link or enter the code you received.
      </p>
      <NativePostForm action="/access/session" className="access-form">
        <input type="hidden" name="mode" value="activate" />
        <input type="hidden" name="next" value={destination} />
        <InviteField />
        <TextField
          label="New password"
          hint="Use 15 to 128 characters."
          type="password"
          name="password"
          autoComplete="new-password"
          minLength={15}
          maxLength={128}
          required
        />
        {error && (
          <Notice tone="danger" announce="alert">
            {error === "busy"
              ? "Activation is busy. Reopen your invitation and try again."
              : error === "length"
                ? "Use 15 to 128 characters, then reopen your invitation."
                : "This invitation is invalid, expired or already used. Request a new one from your clinic."}
          </Notice>
        )}
        <NativePostButton pendingLabel="Activating account…">Activate and sign in</NativePostButton>
      </NativePostForm>
      <div className="access-actions">
        <Link
          className="ui-link"
          href={"/access?next=" + encodeURIComponent(destination)}
        >
          Back to sign in
        </Link>
        <Link className="ui-link" href="/for-providers/signup">
          Set up a new clinic instead
        </Link>
      </div>
    </WorkspaceGate>
  );
}
