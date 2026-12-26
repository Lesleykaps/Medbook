import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AuthCard } from "@/components/v2/auth-card";
import { sessionUser } from "@/lib/v2/auth";
import { notificationPreference } from "@/lib/v2/booking";
import { authTransaction } from "@/lib/v2/runtime";
export const dynamic = "force-dynamic";
export default async function PatientSettings({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const token = (await cookies()).get("medbook_v2_session")?.value;
  if (!token) redirect("/signin");
  const { user, emailUpdates } = await authTransaction(async c => {
    const user = await sessionUser(c,token);
    return { user, emailUpdates: user ? await notificationPreference(c,user.id) : true };
  });
  if (!user?.patient) redirect("/v2/account");
  return <AuthCard eyebrow="Patient settings" title="Your account" description="Your verified identity works across MedBook practitioners."
    notice={(await searchParams).saved ? "Notification setting saved." : undefined}>
    <p><strong>Name:</strong> {user.name}</p><p><strong>Email:</strong> {user.email}</p>
    <p>To change your password, use the secure recovery flow.</p>
    <form className="v2-form" action="/api/v2/notifications/settings" method="post"><label className="v2-check">
      <input type="checkbox" name="emailBookingUpdates" defaultChecked={emailUpdates} />Email updates about my appointments</label>
      <button type="submit">Save notification setting</button></form>
    <form className="v2-form" action="/api/v2/auth/signout" method="post"><button type="submit">Sign out</button></form>
  </AuthCard>;
}
