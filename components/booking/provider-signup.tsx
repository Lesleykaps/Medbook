"use client";
import { startTransition, useActionState } from "react";
import Link from "next/link";
import { Button, Notice, TextField } from "@/components/ui/foundations";
import { InviteField } from "./invite-field";
import {
  requestSignup,
  completeSignup,
} from "@/app/(pro-public)/for-providers/signup/actions";

export function SignupForm({
  verify = false,
  preview,
  trial,
}: {
  verify?: boolean;
  preview: boolean;
  trial: boolean;
}) {
  const [state, action, pending] = useActionState(
    verify ? completeSignup : requestSignup,
    {},
  );
  if (state.sent)
    return (
      <div className="pro-form">
        <Notice
          title={preview ? "Verification link prepared" : "Check your email"}
        >
          {preview
            ? "The local review saves eligible verification links in the private email preview folder."
            : "If the address is eligible, a verification link will arrive shortly."}{" "}
          The link expires in 30 minutes.
        </Notice>
        <Link className="pro-more" href="/for-providers/signup/verify">
          Enter verification code
        </Link>
        <Link href="/access">Already registered? Sign in</Link>
      </div>
    );
  return (
    <form
      className="pro-form"
      action={action}
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        startTransition(() => action(data));
      }}
    >
      {verify ? (
        <>
          <InviteField purpose="verify" />
          <TextField
            label="Your full name"
            name="name"
            autoComplete="name"
            minLength={2}
            maxLength={100}
            required
          />
          <TextField
            label="Create a password"
            name="password"
            type="password"
            autoComplete="new-password"
            minLength={15}
            maxLength={128}
            hint="Use 15 to 128 characters."
            required
          />
          {trial && (
            <label className="pro-check">
              <input type="checkbox" name="trial" value="yes" />
              <span>
                Start with a 14-day Clinic trial. Leave unchecked to start on
                Basic for free.
              </span>
            </label>
          )}
        </>
      ) : (
        <TextField
          label="Work email address"
          name="email"
          type="email"
          autoComplete="email"
          maxLength={254}
          required
          hint={
            preview
              ? "For local review, enter a fictional address ending in @example.test."
              : "We’ll send you a single-use link to verify this address."
          }
        />
      )}
      {state.error && (
        <Notice announce="alert" tone="danger">
          {state.error}
        </Notice>
      )}
      <Button type="submit" pending={pending}>
        {pending
          ? "Please wait…"
          : verify
            ? "Create private practice"
            : "Send verification link"}
      </Button>
      {verify && (
        <Link href="/for-providers/signup">
          Request a new verification link
        </Link>
      )}
    </form>
  );
}
