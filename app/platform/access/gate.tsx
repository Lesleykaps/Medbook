import type { ReactNode } from "react";
import Link from "next/link";
import { MedbookBrand } from "@/components/booking/brand";
import { PrivatePageRefresh } from "@/components/booking/private-page-refresh";
import { SkipLink } from "@/components/ui/foundations";
import "./access.css";

export function OperatorGate({
  stage,
  children,
}: {
  stage: "password" | "factor";
  children: ReactNode;
}) {
  const factor = stage === "factor";
  return (
    <div className="operator-gate">
      <PrivatePageRefresh />
      <SkipLink />
      <header className="operator-mast">
        <MedbookBrand product="MedBook Admin" href="/platform" />
        <Link className="ui-link" href="/access">
          Clinic sign-in
        </Link>
      </header>
      <main id="main-content" tabIndex={-1} className="operator-entry">
        <ol
          aria-label="Operator sign-in progress"
          className="operator-progress"
        >
          <li
            aria-current={factor ? undefined : "step"}
            data-complete={factor || undefined}
          >
            Password
          </li>
          <li aria-current={factor ? "step" : undefined}>Identity check</li>
        </ol>
        <section>{children}</section>
        {process.env.MEDBOOK_LOCAL_PREVIEW === "1" && (
          <p className="operator-local">
            Local rehearsal · Fictional operator accounts
          </p>
        )}
      </main>
    </div>
  );
}
