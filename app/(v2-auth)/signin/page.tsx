import Link from "next/link";
import { AuthCard } from "@/components/v2/auth-card";
export default async function Signin({ searchParams }: { searchParams: Promise<{ error?: string; verified?: string; reset?: string; signedout?: string; next?: string }> }) {
  const q = await searchParams;
  const notice = q.verified ? "Email verified. You can sign in." : q.reset ? "Password updated. Sign in with your new password." : q.signedout ? "You have signed out." : undefined;
  return <AuthCard eyebrow="Secure access" title="Sign in to MedBook" description="Use your verified patient or practitioner account." error={q.error} notice={notice}>
    <form className="v2-form" action="/api/v2/auth/signin" method="post">
      {q.next?.startsWith("/v2/book/") && <input type="hidden" name="next" value={q.next} />}
      <label>Email address<input name="email" type="email" autoComplete="email" required /></label>
      <label>Password<input name="password" type="password" autoComplete="current-password" required /></label>
      <button type="submit">Sign in</button>
    </form><div className="v2-foot"><Link href="/forgot-password">Forgot password?</Link><Link href="/verify-email">Resend verification</Link></div>
  </AuthCard>;
}
