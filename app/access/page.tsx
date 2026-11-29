import Link from "next/link";
import { WorkspaceGate } from "@/components/booking/workspace-gate";
import { patientDestination } from "@/lib/booking/session";

export const metadata = { title: "Sign in | MedBook" };
export default async function AccessPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; next?: string }>;
}) {
  const { error, next } = await searchParams;
  const destination = patientDestination(next ?? null);
  return (
    <WorkspaceGate>
      <h1>Welcome back.</h1>
      <p>Sign in to your MedBook clinic account.</p>
      <form action="/access/session" method="post" className="care-auth-form">
        <input type="hidden" name="mode" value="login" />
        <input type="hidden" name="next" value={destination} />
        <label>
          Email address
          <input
            type="email"
            name="email"
            autoComplete="username"
            maxLength={254}
            required
          />
        </label>
        <label>
          Password
          <input
            type="password"
            name="password"
            autoComplete="current-password"
            maxLength={128}
            required
          />
        </label>
        {error && (
          <p role="alert">
            {error === "busy"
              ? "Sign-in is busy. Try again in a moment."
              : "Sign-in failed. Check your details or try again later."}
          </p>
        )}
        <button className="care-submit">Sign in</button>
      </form>
      <Link
        className="care-textlink"
        href={"/access/activate?next=" + encodeURIComponent(destination)}
      >
        Activate a clinic invitation
      </Link>
    </WorkspaceGate>
  );
}
