import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AuthCard } from "@/components/v2/auth-card";
import { authTransaction } from "@/lib/v2/runtime";
import { sessionUser } from "@/lib/v2/auth";

export const dynamic = "force-dynamic";
export default async function AdminChallenge({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const token = (await cookies()).get("medbook_v2_session")?.value;
  if (!token) redirect("/signin");
  const allowed = await authTransaction(async c => {
    const user = await sessionUser(c, token);
    if (!user) return false;
    const grant = await c.query("SELECT 1 FROM medbook_v2.platform_grants WHERE user_id=$1 AND permission='verification'", [user.id]);
    return Boolean(grant.rowCount);
  });
  if (!allowed) redirect("/v2/account");
  const { error } = await searchParams;
  return <AuthCard eyebrow="MedBook administration" title="Verify administrator access" description="Enter a fresh six-digit code from your authenticator. Approval and credential access require this additional check." error={error}>
    <form className="v2-form" action="/api/v2/verification/mfa" method="post">
      <label>Authenticator code<input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required /></label>
      <button type="submit">Continue to verification</button>
    </form>
  </AuthCard>;
}
