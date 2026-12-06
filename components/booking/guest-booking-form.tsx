"use client";

import Link from "next/link";
import { useActionState } from "react";
import { startGuestBooking } from "@/app/access/register/actions";
import { Button, Notice, TextField } from "@/components/ui/foundations";

export function GuestBookingForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(startGuestBooking, {});
  return (
    <form className="guest-booking-form" action={action}>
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
        hint="Use an email address or phone number to continue."
      />
      <TextField
        name="phone"
        type="tel"
        label="Phone number"
        autoComplete="tel"
        maxLength={40}
        hint="For clinic contact. This does not opt you into WhatsApp updates."
      />
      {state.error && <Notice tone="danger" announce="alert">{state.error}</Notice>}
      <Button type="submit" pending={pending}>
        {pending ? "Opening booking…" : "Continue to appointment times"}
      </Button>
      <p className="guest-booking-signin">A guest booking stays in this browser. Sign in if you want to manage visits from another device.</p>
      <p className="guest-booking-signin">
        Already have a MedBook account?{" "}
        <Link href={"/access?next=" + encodeURIComponent(next)}>Sign in</Link>
      </p>
    </form>
  );
}
