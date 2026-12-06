import Link from "next/link";
import { WorkspaceGate } from "@/components/booking/workspace-gate";
import { InviteField } from "@/components/booking/invite-field";
import { Notice } from "@/components/ui/foundations";
import { NativePostButton, NativePostForm } from "@/components/ui/native-post-form";
import { guestRecoveryPath } from "@/lib/booking/guest-recovery";

export const metadata = {
  title: "Open my guest booking | MedBook",
  robots: { index: false, follow: false },
  referrer: "same-origin" as const,
};
export default async function OpenGuestBooking({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;
  return (
    <WorkspaceGate>
      <h1>Open my guest booking</h1>
      {error ? (
        <Notice tone="danger" announce="alert">
          This link is unavailable, expired, or has already been used. Request a new link to try again.
        </Notice>
      ) : (
        <NativePostForm action={guestRecoveryPath + "/session"} className="access-form">
          <input type="hidden" name="mode" value="open" />
          <InviteField purpose="verify" collapseEmailLink />
          <NativePostButton pendingLabel="Opening booking…">View booking</NativePostButton>
        </NativePostForm>
      )}
      <Link className="ui-link" href={guestRecoveryPath}>Request another link</Link>
    </WorkspaceGate>
  );
}
