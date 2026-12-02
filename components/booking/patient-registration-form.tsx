"use client";
import Link from "next/link";
import { startTransition, useActionState } from "react";
import {
  completePatientRegistration,
  requestPatientLink,
} from "@/app/access/register/actions";
import { Button, Notice, TextField } from "@/components/ui/foundations";
import { InviteField } from "./invite-field";

export function PatientRegistrationForm({
  next,
  preview = false,
  verify = false,
}: {
  next?: string;
  preview?: boolean;
  verify?: boolean;
}) {
  const [state, action, pending] = useActionState(
    verify ? completePatientRegistration : requestPatientLink,
    {},
  );
  const signIn = next ? "/access?next=" + encodeURIComponent(next) : "/access";
  return (
    <form
      className="access-form"
      action={action}
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        startTransition(() => action(data));
      }}
    >
      {state.sent && (
        <Notice
          title={preview ? "Check the local email preview" : "Check your email"}
        >
          {preview
            ? "For an eligible address, open the link in the private patient-signup email preview."
            : "If this address is eligible, you’ll receive a verification link."}{" "}
          The link lasts 30 minutes. You can request another after one minute.
        </Notice>
      )}
      {verify ? (
        <>
          <InviteField purpose="verify" collapseEmailLink />
          <TextField
            name="name"
            label="Full name"
            autoComplete="name"
            required
            minLength={2}
            maxLength={100}
          />
          <TextField
            name="password"
            type="password"
            label="Password (optional)"
            autoComplete="new-password"
            hint="Leave blank for guest booking, or use 15 to 128 characters to create a reusable sign-in."
            minLength={15}
            maxLength={128}
          />
        </>
      ) : (
        <>
          <input type="hidden" name="next" value={next} />
          <TextField
            name="email"
            type="email"
            label="Email address"
            autoComplete="email"
            required
            maxLength={254}
            hint={
              preview
                ? "For this local review, use a fictional address ending in @example.test."
                : "We’ll send a single-use verification link to this address."
            }
          />
        </>
      )}
      {state.error && (
        <Notice tone="danger" announce="alert">
          {state.error}
        </Notice>
      )}
      <Button type="submit" pending={pending}>
        {pending
          ? "Please wait…"
          : verify
            ? "Verify email and continue"
            : state.sent
              ? "Send another link"
              : "Send verification link"}
      </Button>
      {state.sent && (
        <Link className="ui-link" href="/access/register/verify">
          Enter a verification code
        </Link>
      )}
      <Link className="ui-link" href={signIn}>
        Already registered? Sign in
      </Link>
      {verify && (
        <Link className="ui-link" href="/find-care">
          Find your doctor to request a new link
        </Link>
      )}
    </form>
  );
}
