"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

type Area = "patient" | "pro" | "admin";
const navigation: Record<Area, { label: string; href: string }[]> = {
  patient: [
    { label: "Appointments", href: "/v2/patient" },
    { label: "Find care", href: "/v2/marketplace" },
    { label: "Account settings", href: "/v2/patient/settings" },
    { label: "Support", href: "/v2/support" },
  ],
  pro: [
    { label: "Overview", href: "/v2/pro" },
    { label: "Appointments", href: "/v2/pro/appointments" },
    { label: "Calendar", href: "/v2/pro/calendar" },
    { label: "Profile & onboarding", href: "/v2/onboarding" },
    { label: "Services & pricing", href: "/v2/onboarding#services" },
    { label: "Availability", href: "/v2/onboarding#availability" },
    { label: "Verification", href: "/v2/onboarding#verification" },
    { label: "Subscription", href: "/v2/pro/subscription" },
    { label: "Settings", href: "/v2/pro/settings" },
    { label: "Support", href: "/v2/support" },
  ],
  admin: [
    { label: "Overview", href: "/v2/admin" },
    { label: "Verification", href: "/v2/admin/verification" },
    { label: "Practitioners", href: "/v2/admin/practitioners" },
    { label: "Patients", href: "/v2/admin/patients" },
    { label: "Appointments", href: "/v2/admin/appointments" },
    { label: "Billing", href: "/v2/admin/billing" },
    { label: "Marketplace", href: "/v2/admin/marketplace" },
    { label: "Support", href: "/v2/admin/support" },
    { label: "Audit", href: "/v2/admin/audit" },
  ],
};
const names: Record<Area, string> = {
  patient: "Your appointments",
  pro: "MedBook Pro",
  admin: "MedBook Admin",
};

export function WorkspaceFrame({ area, children }: { area: Area; children: React.ReactNode }) {
  const pathname = usePathname();
  if (area === "admin" && pathname === "/v2/admin/challenge") return <>{children}</>;
  return <div className={`v2-workspace v2-workspace--${area}`}>
    <aside className="v2-workspace-rail">
      <p className="v2-workspace-kicker">Workspace</p>
      <p className="v2-workspace-name">{names[area]}</p>
      <details className="v2-workspace-mobile-menu"><summary>Workspace menu · {names[area]}</summary>
        <nav aria-label={`${names[area]} mobile navigation`} className="v2-workspace-nav">
          {navigation[area].map(item => <Link key={item.href} href={item.href} aria-current={pathname === item.href && !item.href.includes("#") ? "page" : undefined}>{item.label}</Link>)}
          <Link href="/v2/account">Account</Link><Link href="/">MedBook home</Link>
        </nav>
      </details>
      <nav aria-label={`${names[area]} navigation`} className="v2-workspace-nav v2-workspace-desktop-nav">
        {navigation[area].map(item => {
          const exact = item.href.split("#")[0];
          const active = pathname === exact && !item.href.includes("#");
          return <Link key={item.href} href={item.href} aria-current={active ? "page" : undefined}>{item.label}</Link>;
        })}
      </nav>
      <div className="v2-workspace-rail-foot"><Link href="/v2/account">Account</Link><Link href="/">MedBook home</Link></div>
    </aside>
    <div className="v2-workspace-body">
      <div className="v2-workspace-topline"><span>{names[area]}</span><Link href={area === "patient" ? "/v2/marketplace" : "/v2/account"}>{area === "patient" ? "Find care" : "Account"}</Link></div>
      <div className="v2-workspace-content">{children}</div>
    </div>
  </div>;
}
