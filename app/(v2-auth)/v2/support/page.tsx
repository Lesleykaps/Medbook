import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthCard } from "@/components/v2/auth-card";
import { authTransaction } from "@/lib/v2/runtime";
import { PlatformError, userSupportCases } from "@/lib/v2/platform-admin";

export const dynamic = "force-dynamic";
export default async function Support({searchParams}:{searchParams:Promise<{saved?:string;error?:string}>}) {
  const token = (await cookies()).get("medbook_v2_session")?.value;
  if (!token) redirect("/signin");
  let cases;
  try { cases = await authTransaction(c => userSupportCases(c,token)); }
  catch (error) { if (error instanceof PlatformError) redirect("/signin"); throw error; }
  const query = await searchParams;
  return <AuthCard wide eyebrow="MedBook support" title="How can we help?" description="Send an account or service issue to the MedBook platform team. Avoid adding private medical details unless they are necessary for the issue."
    notice={query.saved ? "Your case was received." : undefined} error={query.error}>
    <form className="v2-form" action="/api/v2/platform/ticket" method="post">
      <label>Type<select name="category"><option value="support">Support request</option><option value="complaint">Complaint</option></select></label>
      <label>Subject<input name="subject" minLength={5} maxLength={160} required /></label>
      <label>Details<textarea name="detail" minLength={10} maxLength={3000} rows={5} required /></label>
      <button type="submit">Send case</button></form>
    <h2>Your cases</h2>{cases.length ? <ul>{cases.map(item=><li key={item.id}>{item.subject} · {item.status.replaceAll("_"," ")}
      {item.admin_note && <p>Platform response: {item.admin_note}</p>}</li>)}</ul> : <p>No cases submitted yet.</p>}
    <p><Link href="/v2/account">← Account</Link></p>
  </AuthCard>;
}
