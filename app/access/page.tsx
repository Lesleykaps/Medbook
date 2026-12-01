import Link from "next/link";
import { headers } from "next/headers";
import { WorkspaceGate } from "@/components/booking/workspace-gate";
import {
  ActionLink,
  Button,
  Notice,
  TextField,
} from "@/components/ui/foundations";
import {
  patientDestination,
  practiceDestination,
  receptionDestination,
} from "@/lib/booking/session";
import { patientSignupMail } from "@/lib/booking/patient-registration";
import { directoryMode } from "@/lib/discovery/context";
import {
  publicBookingChoice,
  publishedBookingTarget,
} from "@/lib/discovery/publications";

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
  const choice = publicBookingChoice(destination);
  const booking =
    choice && patientSignupMail((await headers()).get("host"))
      ? await publishedBookingTarget(
          await directoryMode(),
          choice.clinic,
          choice.slug,
        )
      : null;
  return (
    <WorkspaceGate>
      {booking && choice ? (
        <>
          <h1>Continue your booking</h1>
          <p>
            {booking.doctor} · {booking.clinic}
          </p>
          <ActionLink
            href={"/access/register?next=" + encodeURIComponent(choice.path)}
          >
            Create a patient account
          </ActionLink>
          <h2 className="access-existing">Already registered? Sign in</h2>
        </>
      ) : (
        <>
          <h1>Sign in to MedBook</h1>
          <p>Use your registered MedBook email and password.</p>
        </>
      )}
      {verified === "1" && (
        <Notice tone="success">Email verified. Sign in to continue.</Notice>
      )}
      {reset === "1" && (
        <Notice tone="success">
          Your password was updated. Sign in with the new password.
        </Notice>
      )}
      <form action="/access/session" method="post" className="access-form">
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
        <Button type="submit">Sign in</Button>
      </form>
      <Link
        className="ui-link"
        href={"/access/activate?next=" + encodeURIComponent(destination)}
      >
        Activate a clinic invitation
      </Link>
    </WorkspaceGate>
  );
}
