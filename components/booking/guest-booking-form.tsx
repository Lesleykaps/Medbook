"use client";

import Link from "next/link";
import { startTransition, useActionState, useState } from "react";
import { startGuestBooking } from "@/app/access/register/actions";
import { Button, Notice, TextField } from "@/components/ui/foundations";

export function GuestBookingForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(startGuestBooking, {});
  const [createAccount, setCreateAccount] = useState(false);
  return (
    <form
      className="guest-booking-form"
      action={action}
      onSubmit={(event) => {
        event.preventDefault();
        startTransition(() => action(new FormData(event.currentTarget)));
      }}
    >
      <input type="hidden" name="next" value={next} />
      <TextField
        name="name"
        label="Your full name"
        autoComplete="name"
        minLength={2}
        maxLength={100}
        required
      />
      <TextField
        name="email"
        type="email"
        label="Email address"
        autoComplete="email"
        maxLength={254}
        required={createAccount}
        hint="Use email or a WhatsApp number. We use your details only for this appointment."
      />
      <TextField
        name="phone"
        type="tel"
        label="WhatsApp number"
        autoComplete="tel"
        maxLength={40}
        hint="For example, 0771234567 or +263771234567."
      />
      <label className="guest-account-choice">
        <input
          type="checkbox"
          checked={createAccount}
          onChange={(event) => setCreateAccount(event.target.checked)}
        />
        Create a MedBook account for future bookings
      </label>
      {createAccount && (
        <TextField
          name="password"
          type="password"
          label="Create a password"
          autoComplete="new-password"
          minLength={15}
          maxLength={128}
          required
          hint="Use 15 to 128 characters."
        />
      )}
      {state.error && <Notice tone="danger" announce="alert">{state.error}</Notice>}
      <Button type="submit" pending={pending}>
        {pending ? "Opening booking…" : "Continue to appointment times"}
      </Button>
      <p className="guest-booking-signin">
        Already have a MedBook account?{" "}
        <Link href={"/access?next=" + encodeURIComponent(next)}>Sign in</Link>
      </p>
    </form>
  );
}
