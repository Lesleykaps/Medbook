"use client";
import { useActionState } from "react";
import Link from "next/link";
import { Button, Notice } from "@/components/ui/foundations";
import {
  staffSecurity,
  type SecurityResult,
} from "@/app/access/security/actions";
export function StaffSecurity({
  enrolled,
  verified,
  owner,
  policy,
  fresh,
  next,
}: {
  enrolled: boolean;
  verified: boolean;
  owner: boolean;
  policy: boolean;
  fresh: boolean;
  next: string;
}) {
  const [state, action, busy] = useActionState(
    staffSecurity,
    {} as SecurityResult,
  );
  const complete = verified || state.done;
  return (
    <div className="portal-card-stack">
      {state.error && (
        <Notice tone="danger" announce="alert">
          {state.error}
        </Notice>
      )}
      {state.codes?.length ? (
        <section className="portal-panel">
          <h2>Save your recovery codes</h2>
          <p>
            Store these codes somewhere private. Each code can be used once if
            you lose your authenticator.
          </p>
          <ul>
            {state.codes.map((code) => (
              <li key={code}>
                <code>{code}</code>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {complete ? (
        <>
          <p>Your authenticator is active for this account.</p>
          <Link className="portal-text" href={next}>
            Continue to my workspace
          </Link>
          {owner && !policy && !state.required && (
            <form className="portal-form" action={action}>
              <p>
                Require every clinic administrator to verify an authenticator at
                sign-in. Active administrator sessions will also need
                verification.
              </p>
              <label>
                <input type="checkbox" required /> Require this for all clinic
                administrators
              </label>
              <Button name="intent" value="require" disabled={busy}>
                Apply requirement
              </Button>
            </form>
          )}
          {(policy || state.required) && owner && (
            <Notice>
              All clinic administrators must use an authenticator.
            </Notice>
          )}
        </>
      ) : !fresh ? (
        <>
          <p>
            Sign in again to continue setting up or verifying your
            authenticator.
          </p>
          <Link
            className="portal-text"
            href="/access?next=%2Faccess%2Fsecurity"
          >
            Sign in again
          </Link>
        </>
      ) : (
        <>
          {!enrolled && (
            <form action={action} className="portal-form">
              <p>
                Use an authenticator app to protect your clinic account. Choose
                manual entry in the app and use a time-based code.
              </p>
              <Button
                name="intent"
                value="begin"
                variant="secondary"
                disabled={busy}
              >
                {state.secret ? "Generate a new setup key" : "Get setup key"}
              </Button>
            </form>
          )}
          {state.secret && (
            <p>
              Manual setup key{" "}
              <code className="staff-setup-key">{state.secret}</code>
            </p>
          )}
          {(enrolled || state.secret || state.error) && (
            <form action={action} className="portal-form">
              <label className="portal-field">
                {enrolled
                  ? "Authenticator or recovery code"
                  : "Code from your authenticator"}
                <input
                  name="code"
                  required
                  autoComplete="one-time-code"
                  maxLength={45}
                  spellCheck={false}
                />
              </label>
              <Button name="intent" value="verify" disabled={busy}>
                Verify code
              </Button>
            </form>
          )}
        </>
      )}
    </div>
  );
}
