import { redirect } from "next/navigation";
import { Button, Notice, TextField } from "@/components/ui/foundations";
import {
  optionalOperator,
  operatorDestination,
  requirePlatformEnabled,
} from "@/lib/platform/auth";
import { OperatorGate } from "./gate";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Operator sign-in",
  robots: { index: false, follow: false },
};
export default async function OperatorSignIn({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string; signedout?: string }>;
}) {
  requirePlatformEnabled();
  const [params, actor] = await Promise.all([searchParams, optionalOperator()]);
  const next = operatorDestination(params.next);
  if (actor) redirect(next);
  return (
    <OperatorGate stage="password">
      <h1>Operator sign-in</h1>
      <p>
        Use your MedBook Admin email and password to continue to the identity
        check.
      </p>
      <form
        className="access-form"
        method="post"
        action="/platform/access/session"
        aria-describedby={params.error ? "operator-sign-in-error" : undefined}
      >
        <input type="hidden" name="mode" value="login" />
        <input type="hidden" name="next" value={next} />
        {params.signedout === "1" && (
          <Notice tone="success">You have signed out of MedBook Admin.</Notice>
        )}
        {params.error && (
          <Notice tone="danger" announce="alert">
            <span id="operator-sign-in-error">
              {params.error === "busy"
                ? "Sign-in is busy. Try again in a moment."
                : params.error === "expired"
                  ? "Your identity check expired. Sign in to start another."
                  : "Check your sign-in details or try again later."}
            </span>
          </Notice>
        )}
        <TextField
          label="Operator email"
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
        <Button type="submit">Continue</Button>
      </form>
    </OperatorGate>
  );
}
