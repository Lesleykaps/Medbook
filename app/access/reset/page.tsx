import Link from "next/link";
import { WorkspaceGate } from "@/components/booking/workspace-gate";
import { InviteField } from "@/components/booking/invite-field";
import { TextField, Button, Notice } from "@/components/ui/foundations";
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
      <form className="access-form" action="/access/session" method="post">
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
        <Button type="submit">Reset password</Button>
      </form>
      <Link
        className="ui-link"
        href={"/access/recover?next=" + encodeURIComponent(next)}
      >
        Request another link
      </Link>
    </WorkspaceGate>
  );
}
