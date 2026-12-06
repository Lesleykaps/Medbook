import Link from "next/link";
import { headers } from "next/headers";
import { WorkspaceGate } from "@/components/booking/workspace-gate";
import { Notice, TextField } from "@/components/ui/foundations";
import { NativePostButton, NativePostForm } from "@/components/ui/native-post-form";
import { guestRecoveryMail, guestRecoveryPath } from "@/lib/booking/guest-recovery";

export const metadata = {
  title: "Find my guest booking | MedBook",
  robots: { index: false, follow: false },
  referrer: "same-origin" as const,
};
export default async function FindGuestBooking({
  searchParams,
}: {
  searchParams: Promise<{ sent?: string }>;
}) {
  const available = guestRecoveryMail((await headers()).get("host"));
  const { sent } = await searchParams;
  return (
    <WorkspaceGate>
      <h1>Find my guest booking</h1>
      {available ? (
        <>
          <p>Use the email you entered at the start of guest booking and the reference shown when you booked. You don’t need an account.</p>
          {sent === "1" && (
            <Notice tone="info" title="Check your email">
              If those details match a guest booking, you’ll receive a single-use link. It expires after 30 minutes. If you don’t receive it, check your spam folder or contact the clinic.
            </Notice>
          )}
          <NativePostForm action={guestRecoveryPath + "/session"} className="access-form">
            <input type="hidden" name="mode" value="request" />
            <TextField name="reference" label="Booking reference" required maxLength={15} hint="Starts with MB-" autoComplete="off" />
            <TextField type="email" name="email" label="Booking email" required maxLength={254} autoComplete="email" />
            <NativePostButton pendingLabel="Requesting link…">Email me a link</NativePostButton>
          </NativePostForm>
          <p>If you booked with a phone number only or don’t have your reference, contact the clinic.</p>
        </>
      ) : (
        <p>Online guest booking recovery isn’t available here. Please contact the clinic to check your appointment.</p>
      )}
      <Link className="ui-link" href="/access">Back to sign in</Link>
    </WorkspaceGate>
  );
}
