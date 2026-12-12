import Link from "next/link";
import { AuthCard } from "@/components/v2/auth-card";
export default async function Register({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return <AuthCard eyebrow="Patient account" title="Create your MedBook account" description="Keep appointments with different practitioners in one place. You can also book as a guest without an account." error={error}>
    <form className="v2-form" action="/api/v2/auth/register-patient" method="post">
      <label>Full name<input name="name" autoComplete="name" required minLength={2} maxLength={160} /></label>
      <label>Email address<input name="email" type="email" autoComplete="email" required /></label>
      <label>Password<input name="password" type="password" autoComplete="new-password" minLength={12} required /></label>
      <label className="v2-check"><input name="terms" type="checkbox" required />I agree to the MedBook terms and acknowledge the privacy notice.</label>
      <button type="submit">Create account</button>
    </form><div className="v2-foot"><span>Already registered? <Link href="/signin">Sign in</Link></span></div>
  </AuthCard>;
}
