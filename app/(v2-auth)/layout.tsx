import Image from "next/image";
import Link from "next/link";
import { cookies } from "next/headers";
import { authPool } from "@/lib/v2/runtime";
import { sessionUser } from "@/lib/v2/auth";
export const metadata = { title: "MedBook account", description: "Secure patient and practitioner access to MedBook." };

export default async function V2AuthLayout({ children }: { children: React.ReactNode }) {
  const token = (await cookies()).get("medbook_v2_session")?.value;
  const user = token ? await (async () => { const client = await authPool().connect(); try { return await sessionUser(client, token); } finally { client.release(); } })() : null;
  const workspace = user?.administrator ? "/v2/admin" : user?.practitioner ? "/v2/pro" : "/v2/patient";
  return <div className="v2-shell">
    <nav className="v2-nav" aria-label="MedBook">
      <Link href="/"><Image src="/brand/wordmark.svg" alt="MedBook" width={132} height={35} /></Link>
      <div className="v2-links"><Link href="/v2/marketplace">Find care</Link><Link href="/pro">MedBook Pro</Link>{user ? <><Link href={workspace}>My workspace</Link><Link href="/v2/account">Account</Link></> : <><Link href="/signin">Sign in</Link><Link className="v2-nav-action" href="/register">Create account</Link></>}</div>
    </nav>
    <main id="main-content" tabIndex={-1} className="v2-main">{children}</main>
  </div>;
}
