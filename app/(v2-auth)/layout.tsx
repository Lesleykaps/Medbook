import Image from "next/image";
import Link from "next/link";
import { cookies } from "next/headers";
export const metadata = { title: "MedBook account", description: "Secure patient and practitioner access to MedBook." };

export default async function V2AuthLayout({ children }: { children: React.ReactNode }) {
  const hasSession = Boolean((await cookies()).get("medbook_v2_session")?.value);
  return <div className="v2-shell">
    <nav className="v2-nav" aria-label="MedBook V2">
      <Link href="/"><Image src="/brand/wordmark.svg" alt="MedBook" width={132} height={35} /></Link>
      <div className="v2-links"><Link href="/v2/marketplace">Find care</Link><Link href="/register">Create account</Link><Link href="/pro/signup">MedBook Pro</Link><Link href={hasSession ? "/v2/account" : "/signin"}>{hasSession ? "Account" : "Sign in"}</Link></div>
    </nav>
    <main id="main-content" tabIndex={-1} className="v2-main">{children}</main>
  </div>;
}
