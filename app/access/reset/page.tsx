import { NativePostButton, NativePostForm } from "@/components/ui/native-post-form";
import Link from "next/link";
import { WorkspaceGate } from "@/components/booking/workspace-gate";
import { InviteField } from "@/components/booking/invite-field";
import { TextField, Notice } from "@/components/ui/foundations";
import { patientDestination } from "@/lib/booking/session";
export const metadata = {
  title: "Reset your password | MedBook",
  referrer: "same-origin" as const,
  robots: { index: false },
};
export default async function Reset({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const q = await searchParams,
    next = patientDestination(q.next ?? "/patient");
  return (
    <WorkspaceGate>
      <h1>Set a new password</h1>
      <p>Use the single-use link or code sent to your account email.</p>
      <NativePostForm className="access-form" action="/access/session">
        <input type="hidden" name="mode" value="reset" />
        <input type="hidden" name="next" value={next} />
        <InviteField purpose="reset" />
        <TextField
          name="password"
          label="New password"
          type="password"
          autoComplete="new-password"
          minLength={15}
          maxLength={128}
          hint="Use 15 to 128 characters."
          required
        />
        {q.error && (
          <Notice tone="danger" announce="alert">
            {q.error === "length"
              ? "Use 15 to 128 characters."
              : "This recovery link expired or has already been used."}
          </Notice>
        )}
        <NativePostButton pendingLabel="Resetting password…">Reset password</NativePostButton>
      </NativePostForm>
      <Link
        className="ui-link"
        href={"/access/recover?next=" + encodeURIComponent(next)}
      >
        Request another link
      </Link>
    </WorkspaceGate>
  );
}
