import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AuthCard } from "@/components/v2/auth-card";
import { asPractitioner, ownProfile } from "@/lib/v2/practitioner";

export const dynamic = "force-dynamic";
export default async function PractitionerOnboarding({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string }> }) {
  const token = (await cookies()).get("medbook_v2_session")?.value;
  if (!token) redirect("/signin");
  const profile = await asPractitioner(token, ownProfile);
  if (!profile) redirect("/v2/account");
  const query = await searchParams;
  return <AuthCard eyebrow="MedBook Pro" title="Your practitioner profile" description="Prepare your private profile. It will not appear in search until professional verification and publication checks are complete." error={query.error} notice={query.saved ? "Your profile draft was saved." : undefined}>
    <form className="v2-form" action="/api/v2/practitioner/profile" method="post">
      <label>Public name<input name="publicName" defaultValue={profile.public_name ?? ""} required minLength={2} maxLength={160} /></label>
      <label>Professional title<input name="title" defaultValue={profile.title ?? ""} required minLength={2} maxLength={160} /></label>
      <label>About your practice<textarea name="biography" defaultValue={profile.biography ?? ""} maxLength={3000} rows={7} /></label>
      <button type="submit">Save draft</button>
    </form>
  </AuthCard>;
}
