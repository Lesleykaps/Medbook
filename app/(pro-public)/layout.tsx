import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { MedbookBrand } from "@/components/booking/brand";
import { SkipLink } from "@/components/ui/foundations";
import { sessionActor } from "@/lib/booking/session";
import { providerWorkspace } from "@/lib/onboarding/navigation";
import "./provider.css";

export default async function ProPublicLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const actor = await sessionActor();
  const destination = actor ? await providerWorkspace(actor) : "/access";
  return (
    <div className="pro-public">
      <SkipLink />
      <header className="pro-header">
        <div className="pro-wrap">
          <MedbookBrand product="MedBook Pro" href="/for-providers" />
          <nav aria-label="Practice navigation">
            <Link href="/pricing">Pricing</Link>
            <Link className="pro-login" href={destination}>
              {actor ? "Workspace" : "Sign in"}{" "}
              <ArrowUpRight size={15} aria-hidden="true" />
            </Link>
          </nav>
        </div>
      </header>
      <main id="main-content" tabIndex={-1}>
        {children}
      </main>
      <footer className="pro-footer">
        <div className="pro-wrap">
          <MedbookBrand product="MedBook Pro" href="/for-providers" />
          <Link href="/">
            MedBook patient marketplace{" "}
            <ArrowUpRight size={15} aria-hidden="true" />
          </Link>
        </div>
      </footer>
    </div>
  );
}
