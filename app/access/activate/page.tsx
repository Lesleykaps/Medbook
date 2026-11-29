import Link from "next/link";
import { InviteField } from "@/components/booking/invite-field";
import { WorkspaceGate } from "@/components/booking/workspace-gate";
import { patientDestination } from "@/lib/booking/session";

export const metadata = {
  title: "Activate your account | MedBook",
  referrer: "same-origin" as const,
};

export default async function ActivatePage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; next?: string }>;
}) {
  const { error, next } = await searchParams;
  return (
    <WorkspaceGate>
      <h1>Activate your account.</h1>
      <p>
        Open your clinic invitation or enter the code you received. Choose a
        password of at least 15 characters.
      </p>
      <form action="/access/session" method="post" className="care-auth-form">
        <input type="hidden" name="mode" value="activate" />
        <input
          type="hidden"
          name="next"
          value={patientDestination(next ?? null)}
        />
        <InviteField />
        <label>
          New password
          <input
            type="password"
            name="password"
            autoComplete="new-password"
            minLength={15}
            maxLength={128}
            required
          />
        </label>
        {error && (
          <p role="alert">
            {error === "busy"
              ? "Activation is busy. Reopen your invitation and try again."
              : error === "length"
                ? "Use 15 to 128 characters, then reopen your invitation."
                : "This invitation is invalid, expired or already used. Request a new one from your clinic."}
          </p>
        )}
        <button className="care-submit">Activate and sign in</button>
      </form>
      <Link className="care-textlink" href="/access">
        Back to sign in
      </Link>
    </WorkspaceGate>
  );
}
