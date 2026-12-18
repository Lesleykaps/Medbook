import { AuthCard } from "@/components/v2/auth-card";
export default async function ForgotPassword({ searchParams }: { searchParams: Promise<{ sent?: string; error?: string }> }) {
  const q = await searchParams;
  return <AuthCard eyebrow="Account recovery" title="Reset your password" description="Enter your account email. If it exists, we will send a private reset link." error={q.error} notice={q.sent ? "If the address is registered, a reset link has been sent." : undefined}>
    <form className="v2-form" action="/api/v2/auth/recover" method="post"><label>Email address<input name="email" type="email" autoComplete="email" required /></label><button type="submit">Send reset link</button></form>
  </AuthCard>;
}
