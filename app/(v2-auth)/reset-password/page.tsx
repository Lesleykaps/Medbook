import { AuthCard } from "@/components/v2/auth-card";
export const dynamic = "force-dynamic";
export default async function ResetPassword({ searchParams }: { searchParams: Promise<{ token?: string; error?: string }> }) {
  const q = await searchParams;
  return <AuthCard eyebrow="Account recovery" title="Choose a new password" description="Use at least 12 characters. This link can be used only once." error={q.error}>
    {q.token ? <form className="v2-form" action="/api/v2/auth/reset" method="post"><input type="hidden" name="token" value={q.token} /><label>New password<input name="password" type="password" autoComplete="new-password" minLength={12} required /></label><button type="submit">Update password</button></form> : <p>Open the reset link from your email to continue.</p>}
  </AuthCard>;
}
