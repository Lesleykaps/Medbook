import { NativePostButton, NativePostForm } from "@/components/ui/native-post-form";
import Link from "next/link";
import { headers } from "next/headers";
import { WorkspaceGate } from "@/components/booking/workspace-gate";
import { TextField, Notice } from "@/components/ui/foundations";
import { patientDestination } from "@/lib/booking/session";
import { identityMailMode } from "@/lib/booking/identity-mail";
export const metadata = {
  title: "Recover your account | MedBook",
  robots: { index: false },
};
export default async function Recover({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; sent?: string }>;
}) {
  const q = await searchParams,
    next = patientDestination(q.next ?? "/patient");
  const available = identityMailMode((await headers()).get("host"));
  return (
    <WorkspaceGate>
      <h1>Recover your account</h1>
      {available ? (
        <>
          <p>Enter the email you use for your patient account or self-service practice owner account.</p>
          {q.sent === "1" ? (
            <Notice tone="info" title="Check your email">
              If this address has an eligible account, a single-use recovery link
              will arrive. It expires in 30 minutes. You can also ask your
              clinic to reissue your invitation.
            </Notice>
          ) : (
            <NativePostForm
              action="/access/session"
              className="access-form"
            >
              <input type="hidden" name="mode" value="recover" />
              <input type="hidden" name="next" value={next} />
              <TextField
                type="email"
                name="email"
                label="Account email"
                maxLength={254}
                required
                autoComplete="email"
              />
              <NativePostButton pendingLabel="Sending recovery link…">Send recovery link</NativePostButton>
            </NativePostForm>
          )}
        </>
      ) : (
        <p>
          Ask the clinic that invited you for a fresh invitation. Open it to set
          a new password.
        </p>
      )}
      <Link
        className="ui-link"
        href={"/access?next=" + encodeURIComponent(next)}
      >
        Back to sign in
      </Link>
    </WorkspaceGate>
  );
}
