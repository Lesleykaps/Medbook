import Link from "next/link";
import type { ReactNode } from "react";
import type { Actor } from "@/lib/booking/types";
import { ActionLink, SkipLink } from "@/components/ui/foundations";
import { MedbookBrand } from "./brand";
import { PatientMenu } from "./patient-menu";
import { SignedInAccount } from "./signed-in-account";

const links = [
  { href: "/", label: "Home" },
  { href: "/doctors", label: "Find a doctor" },
  { href: "/appointments", label: "My appointments" },
];

export function PatientFrame({
  actor,
  section,
  children,
}: {
  actor: Actor | null;
  section: string;
  children: ReactNode;
}) {
  return (
    <div className="site-shell care-shell mb-shell">
      <SkipLink />
      <header className="site-mast">
        <div className="site-container mast-content">
          <MedbookBrand />
          <nav
            className="site-nav"
            aria-label={actor ? "Patient navigation" : "Public navigation"}
          >
            {links
              .filter((item) => actor || item.href !== "/appointments")
              .map(({ href, label }) => (
                <Link
                  key={href}
                  href={href}
                  prefetch={false}
                  aria-current={label === section ? "page" : undefined}
                >
                  {label}
                </Link>
              ))}
          </nav>
          <div className="site-account">
            {!actor ? (
              <ActionLink href="/access" prefetch={false}>
                Sign in
              </ActionLink>
            ) : actor.demo ? (
              <PatientMenu name={actor.name} />
            ) : (
              <SignedInAccount name={actor.name} />
            )}
          </div>
        </div>
      </header>
      <main id="main-content" className="care-content" tabIndex={-1}>
        {children}
      </main>
      <footer className="site-foot">
        <div className="site-container">
          <MedbookBrand />
          <span>Zimbabwe · Central Africa Time (UTC+2)</span>
        </div>
      </footer>
    </div>
  );
}
