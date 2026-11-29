import Link from "next/link";
import type { ReactNode } from "react";
import type { Actor } from "@/lib/booking/types";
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
    <div className="mb-shell care-shell">
      <a className="care-skip" href="#main-content">
        Skip to content
      </a>
      <header className="care-mast">
        <div className="care-wrap care-mast-inner">
          <MedbookBrand />
          <nav aria-label="Patient navigation">
            {links.map(({ href, label }) => (
              <Link
                key={href}
                href={href}
                aria-current={label === section ? "page" : undefined}
              >
                {label}
              </Link>
            ))}
          </nav>
          {!actor ? (
            <Link href="/access" className="care-submit care-sign-in">
              Sign in
            </Link>
          ) : actor.demo ? (
            <PatientMenu name={actor.name} />
          ) : (
            <SignedInAccount name={actor.name} />
          )}
        </div>
      </header>
      <main id="main-content" className="care-content">
        {children}
      </main>
      <footer className="care-footer">
        <div className="care-wrap care-footer-inner">
          <MedbookBrand />
          <span>
            Zimbabwe<span aria-hidden="true"> · </span>Central Africa Time
            (UTC+2)
          </span>
        </div>
      </footer>
    </div>
  );
}
