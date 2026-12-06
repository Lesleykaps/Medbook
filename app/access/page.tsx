import { NativePostButton, NativePostForm } from "@/components/ui/native-post-form";
import Link from "next/link";
import { WorkspaceGate } from "@/components/booking/workspace-gate";
import { Notice, TextField } from "@/components/ui/foundations";
import {
  patientDestination,
  practiceDestination,
  receptionDestination,
} from "@/lib/booking/session";

export const metadata = {
  title: "Sign in | MedBook",
  robots: { index: false, follow: false },
};
export default async function AccessPage({
  searchParams,
}: {
  searchParams: Promise<{
    error?: string;
    next?: string;
    reset?: string;
    verified?: string;
  }>;
}) {
  const { error, next, reset, verified } = await searchParams;
  const destination =
    practiceDestination(next ?? null) ??
    receptionDestination(next ?? null) ??
    patientDestination(next ?? "/patient");
  return (
    <WorkspaceGate>
      <h1>Sign in to MedBook</h1>
      <p>
        Returning patients and clinic staff can sign in with their MedBook
        email and password.
      </p>
      {verified === "1" && (
        <Notice tone="success">Email verified. Sign in to continue.</Notice>
      )}
      {reset === "1" && (
        <Notice tone="success">
          Your password was updated. Sign in with the new password.
        </Notice>
      )}
      <NativePostForm action="/access/session" className="access-form">
        <input type="hidden" name="mode" value="login" />
        <input type="hidden" name="next" value={destination} />
        <TextField
          label="Email address"
          name="email"
          type="email"
          autoComplete="username"
          maxLength={254}
          required
        />
        <TextField
          label="Password"
          name="password"
          type="password"
          autoComplete="current-password"
          maxLength={128}
          required
        />
        {error && (
          <Notice tone="danger" announce="alert">
            {error === "busy"
              ? "Sign-in is busy. Try again in a moment."
              : "Sign-in failed. Check your details or try again later."}
          </Notice>
        )}
        <Link
          className="ui-link"
          href={"/access/recover?next=" + encodeURIComponent(destination)}
        >
          Forgot your password?
        </Link>
        <NativePostButton pendingLabel="Signing in…">Sign in</NativePostButton>
      </NativePostForm>
      <p className="access-help">Booked without an account? <Link href="/access/guest-booking">Find my guest booking</Link>.</p>
      <p className="access-help">
        New patient? <Link href="/find-care">Find a doctor</Link> and book as
        a guest, or choose to create an account while booking.
      </p>
      <div className="access-actions">
        <Link
          className="ui-link"
          href={"/access/activate?next=" + encodeURIComponent(destination)}
        >
          Activate a staff invitation
        </Link>
        <Link className="ui-link" href="/for-providers/signup">
          Set up a new clinic
        </Link>
      </div>
    </WorkspaceGate>
  );
}
