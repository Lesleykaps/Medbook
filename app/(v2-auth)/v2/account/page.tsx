import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AuthCard } from "@/components/v2/auth-card";
import Link from "next/link";
import { authPool } from "@/lib/v2/runtime";
import { sessionUser } from "@/lib/v2/auth";
export const dynamic = "force-dynamic";
export default async function V2Account() {
  const token = (await cookies()).get("medbook_v2_session")?.value;
  if (!token) redirect("/signin");
  const client = await authPool().connect();
  const user = await sessionUser(client, token).finally(() => client.release());
  if (!user) redirect("/signin");
  return <AuthCard eyebrow={user.practitioner ? "MedBook Pro" : user.patient ? "Patient account" : "MedBook administration"} title={`Welcome, ${user.name}`} description={user.practitioner ? "Your independent practitioner account is active. Your public listing remains private until verification and publication requirements are met." : user.patient ? "Your verified MedBook account is active." : "Use your authenticator to open permitted administrator controls."}>
    <p><strong>Email:</strong> {user.email}</p>
    {user.practitioner && <p><Link href="/v2/pro">Open MedBook Pro workspace</Link> · <Link href="/v2/onboarding">Manage your profile</Link></p>}
    {user.patient && <p><Link href="/v2/patient">Open patient workspace</Link></p>}
    {(user.patient || user.practitioner) && <p><Link href="/v2/support">Support and complaints</Link></p>}
    {user.administrator && <p><Link href="/v2/admin/challenge">Open MedBook administration</Link></p>}
    <form className="v2-form" action="/api/v2/auth/signout" method="post"><button type="submit">Sign out</button></form>
  </AuthCard>;
}
