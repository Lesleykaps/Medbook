import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { MedbookBrand } from "@/components/booking/brand";
import { SkipLink } from "@/components/ui/foundations";
import { sessionActor } from "@/lib/booking/session";
import { providerWorkspace } from "@/lib/onboarding/navigation";
import "./provider.css";
import { CareFooter } from "@/components/booking/care-footer";
import { MobileNavigation } from "@/components/booking/mobile-navigation";

export default async function ProPublicLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const actor = await sessionActor();
  const destination = actor ? await providerWorkspace(actor) : "/access";
  const navigation = (
          <nav aria-label="Practice navigation">
            <Link href="/for-providers#capabilities">Features</Link>
            <Link href="/pricing">Pricing</Link>
            <Link href="/">Marketplace</Link>
            <Link className="pro-login" href={destination}>
              {actor ? "Workspace" : "Sign in"}{" "}
              <ArrowUpRight size={15} aria-hidden="true" />
            </Link>
          </nav>
  );
  return (
    <div className="pro-public">
      <SkipLink />
      <header className="pro-header">
        <div className="pro-wrap">
          <MedbookBrand product="MedBook Pro" href="/for-providers" />
          {navigation}
          <div className="pro-mobile-account"><Link href={destination}>{actor ? "Workspace" : "Sign in"}</Link><MobileNavigation>{navigation}</MobileNavigation></div>
        </div>
      </header>
      <main id="main-content" tabIndex={-1}>
        {children}
      </main>
      <CareFooter />
    </div>
  );
}
