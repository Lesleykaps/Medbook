import Link from "next/link";
import { AuthCard } from "@/components/v2/auth-card";
export default async function PractitionerSignup({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return <AuthCard eyebrow="MedBook Pro" title="Start your practitioner account" description="Create your private workspace now. Your public listing stays unpublished until professional verification is approved." error={error}>
    <form className="v2-form" action="/api/v2/auth/register-practitioner" method="post">
      <label>Full name<input name="name" autoComplete="name" required minLength={2} maxLength={160} /></label>
      <label>Email address<input name="email" type="email" autoComplete="email" required /></label>
      <label>Telephone<input name="phone" type="tel" autoComplete="tel" required /></label>
      <label>Password<input name="password" type="password" autoComplete="new-password" minLength={12} required /></label>
      <label className="v2-check"><input name="terms" type="checkbox" required />I agree to the MedBook Pro terms and acknowledge the privacy notice.</label>
      <button type="submit">Create practitioner account</button>
    </form><div className="v2-foot"><span>Already have an account? <Link href="/signin">Sign in</Link></span></div>
  </AuthCard>;
}
