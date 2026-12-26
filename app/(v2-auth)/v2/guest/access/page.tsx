import { AuthCard } from "@/components/v2/auth-card";
export const dynamic = "force-dynamic";
export default async function GuestAccess({ searchParams }: { searchParams: Promise<{ token?: string; error?: string }> }) {
  const q = await searchParams;
  return <AuthCard eyebrow="Private guest access" title="Open your booking" description="This link can be used once and expires after 30 minutes."
    error={q.error}>
    {q.token ? <form className="v2-form" action="/api/v2/booking/redeem" method="post">
      <input type="hidden" name="token" value={q.token} /><button type="submit">Open appointment</button></form>
      : <p>Request a new link from the guest recovery page.</p>}
  </AuthCard>;
}
