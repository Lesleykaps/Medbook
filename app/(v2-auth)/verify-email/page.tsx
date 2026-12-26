import { AuthCard } from "@/components/v2/auth-card";
export const dynamic = "force-dynamic";
export default async function VerifyEmail({ searchParams }: { searchParams: Promise<{ token?: string; sent?: string; error?: string; next?: string }> }) {
  const q = await searchParams;
  return <AuthCard eyebrow="Email verification" title="Verify your email" description="Open the private link sent to your inbox. Links expire after 30 minutes." error={q.error} notice={q.sent ? "If the address is eligible, a verification link has been sent." : undefined}>
    {q.token && <form className="v2-form" action="/api/v2/auth/verify" method="post"><input type="hidden" name="token" value={q.token} />{q.next?.startsWith("/v2/book/") && <input type="hidden" name="next" value={q.next} />}<button type="submit">Verify email</button></form>}
    <form className="v2-form" action="/api/v2/auth/resend" method="post">{q.next?.startsWith("/v2/book/") && <input type="hidden" name="next" value={q.next} />}<label>Email address<input name="email" type="email" autoComplete="email" required /></label><button type="submit">Send a new link</button></form>
  </AuthCard>;
}
