import Link from "next/link";
import {
  Activity,
  BookOpenCheck,
  Building2,
  CalendarClock,
  FileClock,
  FileText,
  Headset,
  LayoutGrid,
  Settings2,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { WorkspaceChrome } from "@/components/ui/workspace-chrome";
import { PrivatePageRefresh } from "@/components/booking/private-page-refresh";
import type { Operator, PlatformRole } from "@/lib/platform/identity";
import { human, roleLabels } from "@/lib/platform/operations";
import { billTime } from "@/lib/billing/types";
const links: {
  href: string;
  label: string;
  role?: PlatformRole;
  icon: LucideIcon;
}[] = [
  { href: "/platform", label: "Overview", icon: LayoutGrid },
  {
    href: "/platform/verification",
    label: "Verification",
    role: "verification",
    icon: BookOpenCheck,
  },
  {
    href: "/platform/providers",
    label: "Practitioners",
    role: "operations",
    icon: Users,
  },
  {
    href: "/platform/practices",
    label: "Practices",
    role: "operations",
    icon: Building2,
  },
  {
    href: "/platform/appointments",
    label: "Appointments",
    role: "operations",
    icon: CalendarClock,
  },
  {
    href: "/platform/subscriptions",
    label: "Subscriptions",
    role: "finance",
    icon: Wallet,
  },
  {
    href: "/platform/support",
    label: "Support",
    role: "support",
    icon: Headset,
  },
  {
    href: "/platform/content",
    label: "Clinic information",
    role: "operations",
    icon: FileText,
  },
  {
    href: "/platform/audit",
    label: "Audit log",
    role: "audit",
    icon: FileClock,
  },
  {
    href: "/platform/settings",
    label: "Access settings",
    role: "security",
    icon: Settings2,
  },
];
export function AdminPage({
  operator,
  path,
  children,
}: {
  operator: Operator;
  path: string;
  children: ReactNode;
}) {
  const roles = new Set(operator.grants.map((g) => g.role));
  const nav = links
    .filter((l) => !l.role || roles.has(l.role))
    .map(({ href, label, icon: Icon }) => (
      <Link
        key={href}
        href={href}
        prefetch={false}
        aria-current={
          path === href || (href !== "/platform" && path.startsWith(href + "/"))
            ? "page"
            : undefined
        }
      >
        <Icon size={19} aria-hidden="true" />
        {label}
      </Link>
    ));
  return (
    <WorkspaceChrome
      product="MedBook Admin"
      home="/platform"
      context="Platform administration"
      roleLabel={[...roles].map((r) => roleLabels[r]).join(" · ")}
      nav={nav}
      account={
        <div className="gov-account">
          <Link
            href="/platform/account"
            prefetch={false}
            className="gov-account-link"
          >
            {operator.name}
          </Link>
          <form method="post" action="/platform/access/session">
            <input type="hidden" name="mode" value="logout" />
            <button type="submit" className="gov-button">
              Sign out
            </button>
          </form>
        </div>
      }
    >
      <PrivatePageRefresh />
      <div className="gov-page">{children}</div>
    </WorkspaceChrome>
  );
}
export function GovHeading({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children?: ReactNode;
}) {
  return (
    <header className="gov-heading">
      <div>
        {process.env.MEDBOOK_LOCAL_PREVIEW === "1" && (
          <p className="gov-kicker">
            <Activity size={15} aria-hidden="true" />
            Local rehearsal · Fictional records
          </p>
        )}
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {children}
    </header>
  );
}
export function State({ value }: { value: string }) {
  const tone = [
    "approved",
    "paid",
    "verified",
    "active",
    "resolved",
    "clean",
    "published",
    "allowed",
  ].includes(value)
    ? "positive"
    : [
          "suspended",
          "expired",
          "rejected",
          "failed",
          "exception",
          "denied",
        ].includes(value)
      ? "alert"
      : [
            "submitted",
            "under_review",
            "in_progress",
            "pending",
            "escalated",
            "quarantined",
            "needs_information",
          ].includes(value)
        ? "waiting"
        : "neutral";
  return <span className={"gov-state gov-state-" + tone}>{human(value)}</span>;
}
export function GovDate({ value }: { value: Date | null }) {
  return value ? (
    <time dateTime={value.toISOString()}>{billTime(value)}</time>
  ) : (
    <span>—</span>
  );
}
export function WorkspaceFilter({
  model,
  children,
}: {
  model: {
    choices: { id: string; name: string }[];
    current: { id: string; name: string };
  };
  children?: ReactNode;
}) {
  return (
    <form className="gov-filter" method="get">
      {model.choices.length > 1 ? (
        <label>
          Practice
          <select name="workspace" defaultValue={model.current.id}>
            {model.choices.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <>
          <input type="hidden" name="workspace" value={model.current.id} />
          <p className="gov-scope">
            <span>Practice</span>
            <strong>{model.current.name}</strong>
          </p>
        </>
      )}
      {children}
      {(model.choices.length > 1 || children) && (
        <button className="gov-button" type="submit">
          Apply filters
        </button>
      )}
    </form>
  );
}
export function Empty({ children }: { children: ReactNode }) {
  return <p className="gov-empty">{children}</p>;
}
export function PageLinks({
  base,
  query,
  page,
  more,
}: {
  base: string;
  query: Record<string, string>;
  page: number;
  more: boolean;
}) {
  const make = (n: number) =>
    base + "?" + new URLSearchParams({ ...query, page: String(n) });
  return page > 1 || more ? (
    <nav className="gov-links" aria-label="Results pages">
      {page > 1 && <Link href={make(page - 1)}>Previous page</Link>}
      {more && <Link href={make(page + 1)}>Next page</Link>}
    </nav>
  ) : null;
}
