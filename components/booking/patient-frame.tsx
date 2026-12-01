import Link from "next/link";
import type { ReactNode } from "react";
import type { Actor } from "@/lib/booking/types";
import { ActionLink, SkipLink } from "@/components/ui/foundations";
import { MedbookBrand } from "./brand";
import { DemoPatientMenu } from "./demo-patient-menu";
import { PrivatePageRefresh } from "./private-page-refresh";
import { SignedInAccount } from "./signed-in-account";

import { CareFooter } from "./care-footer";
import { MobileNavigation } from "./mobile-navigation";

const publicLinks = [
  { href: "/", label: "Home" },
  { href: "/doctors", label: "Find a doctor" },
  { href: "/clinics", label: "Clinics" },
  { href: "/for-providers", label: "For providers" },
];

export function PatientFrame({
  actor,
  section,
  children,
  review = false,
}: {
  actor: Actor | null;
  section: string;
  children: ReactNode;
  review?: boolean;
}) {
  const navigation = (
    <nav
            className="site-nav"
            aria-label={actor ? "Patient navigation" : "Public navigation"}
          >
            {(actor
              ? [
                  { href: "/patient", label: "Overview" },
                  { href: "/doctors", label: "Find a doctor" },
                  { href: "/appointments", label: "My appointments" },
                  { href: "/account", label: "Account" },
                ]
              : publicLinks
            ).map(({ href, label }) => (
              <Link
                key={href}
                href={!actor && href === "/doctors" ? "/find-care" : href}
                prefetch={false}
                aria-current={label === section ? "page" : undefined}
              >
                {actor && href === "/appointments" ? (
                  <>
                    <span className="nav-long">My appointments</span>
                    <span className="nav-short">Appointments</span>
                  </>
                ) : actor && href === "/doctors" ? (
                  <>
                    <span className="nav-long">Find a doctor</span>
                    <span className="nav-short">Find care</span>
                  </>
                ) : (
                  label
                )}
              </Link>
            ))}
          </nav>
  );
  return (
    <div className="site-shell care-shell mb-shell">
      <SkipLink />
      {actor && <PrivatePageRefresh />}
      <header className="site-mast">
        <div className="site-container mast-content">
          <MedbookBrand />
          {navigation}
          <div className="site-account">
            {!actor ? (
              <>
              <Link href="/access/activate" className="header-invite" prefetch={false}>Activate invitation</Link>
              <ActionLink href="/access" prefetch={false}>
                Sign in
              </ActionLink>
              </>
            ) : actor.demo ? (
              <DemoPatientMenu name={actor.name} />
            ) : (
              <SignedInAccount name={actor.name} />
            )}
            <MobileNavigation>{navigation}</MobileNavigation>
          </div>
        </div>
      </header>
      <main id="main-content" className="care-content" tabIndex={-1}>
        {review && !actor?.demo && (
          <p className="market-preview">
            Local review · Fictional clinic listings
          </p>
        )}
        {children}
      </main>
      <CareFooter />
    </div>
  );
}
