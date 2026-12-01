import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Button, Notice, TextField } from "@/components/ui/foundations";
import {
  challengeCookie,
  optionalOperator,
  operatorDestination,
  requirePlatformEnabled,
} from "@/lib/platform/auth";
import { OperatorGate } from "../gate";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Identity check",
  robots: { index: false, follow: false },
};
export default async function OperatorChallenge({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; step?: string; error?: string }>;
}) {
  requirePlatformEnabled();
  const params = await searchParams,
    next = operatorDestination(params.next),
    again = params.step === "again";
  if (
    again
      ? !(await optionalOperator())
      : !(await cookies()).has(challengeCookie)
  )
    redirect("/platform/access?next=" + encodeURIComponent(next));
  return (
    <OperatorGate stage="factor">
      <h1>{again ? "Verify your identity again" : "Verify your identity"}</h1>
      <p>
        {again ? "This action needs a recent identity check. " : ""}Enter the
        current six-digit code from your authenticator or a saved recovery code.
      </p>
      <form
        className="access-form"
        method="post"
        action="/platform/access/session"
      >
        <input type="hidden" name="mode" value={again ? "stepup" : "mfa"} />
        <input type="hidden" name="next" value={next} />
        {params.error && (
          <Notice tone="danger" announce="alert">
            <span id="operator-factor-error">
              Use a fresh code, or sign in again if this check expired.
            </span>
          </Notice>
        )}
        <TextField
          label="Authenticator or recovery code"
          name="code"
          type="text"
          autoComplete="one-time-code"
          aria-invalid={params.error ? true : undefined}
          aria-describedby={params.error ? "operator-factor-error" : undefined}
          autoCapitalize="none"
          spellCheck={false}
          maxLength={80}
          required
        />
        <Button type="submit">Verify code</Button>
      </form>
      <Link
        className="ui-link"
        href={
          again
            ? "/platform/account"
            : "/platform/access?next=" + encodeURIComponent(next)
        }
      >
        {again ? "Return to account" : "Start sign-in again"}
      </Link>
    </OperatorGate>
  );
}
