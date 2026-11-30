import Link from "next/link";
import { WorkspaceGate } from "@/components/booking/workspace-gate";
import { Button, Notice, TextField } from "@/components/ui/foundations";
import { patientDestination } from "@/lib/booking/session";

export const metadata = {
  title: "Sign in | MedBook",
  robots: { index: false, follow: false },
};
export default async function AccessPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; next?: string }>;
}) {
  const { error, next } = await searchParams;
  const destination = patientDestination(next ?? null);
  return (
    <WorkspaceGate>
      <h1>Sign in to MedBook</h1>
      <p>Use the account linked to your clinic invitation.</p>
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
