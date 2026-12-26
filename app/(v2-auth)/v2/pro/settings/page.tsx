import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthCard } from "@/components/v2/auth-card";
import { sessionUser } from "@/lib/v2/auth";
import { notificationPreference } from "@/lib/v2/booking";
import { authTransaction } from "@/lib/v2/runtime";
export const dynamic = "force-dynamic";
export default async function PractitionerSettings({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const token = (await cookies()).get("medbook_v2_session")?.value;
  if (!token) redirect("/signin");
  const { user,emailUpdates } = await authTransaction(async c => {
    const user = await sessionUser(c,token);
    return { user,emailUpdates:user ? await notificationPreference(c,user.id) : true };
  });
  if (!user?.practitioner) redirect("/v2/account");
  return <AuthCard eyebrow="MedBook Pro settings" title="Notifications" description="Choose how appointment updates reach you. In-app notices remain available in your workspace."
    notice={(await searchParams).saved ? "Notification setting saved." : undefined}>
    <form className="v2-form" action="/api/v2/notifications/settings" method="post"><label className="v2-check">
      <input type="checkbox" name="emailBookingUpdates" defaultChecked={emailUpdates} />Email updates about appointment requests and changes</label>
      <button type="submit">Save notification setting</button></form>
    <p><Link href="/v2/pro">← Workspace</Link></p>
  </AuthCard>;
}
