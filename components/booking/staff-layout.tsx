"use client";

import { PrivatePageRefresh } from "./private-page-refresh";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useTransition } from "react";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import {
  CalendarDays,
  CalendarClock,
  ChartNoAxesCombined,
  ChevronDown,
  ClipboardList,
  ShieldCheck,
  Headset,
  Settings2,
  Stethoscope,
  UserRound,
  Wallet,
} from "lucide-react";
import { switchView } from "@/app/booking-actions";
import { SignedInAccount } from "./signed-in-account";
import { MedbookBrand } from "./brand";
import { SkipLink } from "@/components/ui/foundations";
import { WorkspaceChrome } from "@/components/ui/workspace-chrome";
import { ToastProvider } from "@/components/doctor/toast";
import { roleHome, type Actor, type Role } from "@/lib/booking/types";
import "@/app/staff-design.css";

const navigation = {
  doctor: [
    {
      href: "/practice/calendar",
      label: "Practice calendar",
      icon: CalendarDays,
    },
    { href: "/doctor/schedule", label: "My schedule", icon: CalendarDays },
    {
      href: "/doctor/availability",
      label: "Availability",
      icon: CalendarClock,
    },
    { href: "/doctor/earnings", label: "Earnings", icon: Wallet },
    { href: "/doctor/settings", label: "Settings", icon: Settings2 },
    { href: "/practice/verification", label: "Credential submissions", icon: ShieldCheck },
    { href: "/practice/support", label: "Help and complaints", icon: Headset },
  ],
  receptionist: [
    {
      href: "/practice/calendar",
      label: "Practice calendar",
      icon: CalendarDays,
    },
    { href: "/reception", label: "Daily queue", icon: ClipboardList },
    { href: "/practice/support", label: "Help and complaints", icon: Headset },
    { href: "/reception/new", label: "New appointment", icon: CalendarDays },
    {
      href: "/reception/messages",
      label: "Message follow-up",
      icon: CalendarClock,
    },
  ],
  admin: [
    { href: "/practice/onboarding", label: "Practice setup", icon: ClipboardList },
    {
      href: "/practice/calendar",
      label: "Practice calendar",
      icon: CalendarDays,
    },
    { href: "/practice/staff", label: "Staff and access", icon: ShieldCheck },
    { href: "/practice/settings", label: "Practice settings", icon: Settings2 },
    { href: "/practice/verification", label: "Credential submissions", icon: ShieldCheck },
    { href: "/practice/support", label: "Help and complaints", icon: Headset },
    { href: "/practice/billing", label: "Subscription and billing", icon: Wallet },
    { href: "/finance/subscriptions", label: "Payment reconciliation", icon: ClipboardList },
    { href: "/admin/reminders", label: "Reminder timing", icon: CalendarClock },
    { href: "/admin/appointments", label: "Appointments", icon: ClipboardList },
    { href: "/admin/availability", label: "Availability", icon: CalendarClock },
    { href: "/admin/data-requests", label: "Data requests", icon: ShieldCheck },
    { href: "/admin/doctors", label: "Doctors", icon: Stethoscope },
    { href: "/admin/analytics", label: "Practice reports", icon: ChartNoAxesCombined },
  ],
};

const workspaces = [
  { id: "patient", label: "Patient portal", icon: UserRound },
  { id: "doctor", label: "Doctor schedule", icon: CalendarDays },
  { id: "admin", label: "Admin appointments", icon: ClipboardList },
] as const;

function WorkspaceMenu({ actor }: { actor: Actor }) {
  const params = useSearchParams();
  const [pending, startTransition] = useTransition();
  const initials = actor.name
    .replace(/^Dr\.?\s+/i, "")
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0])
    .join("");

  function switchTo(role: Role) {
    const form = new FormData();
    form.set("view", role);
    const reference = params.get("ref");
    if (reference && role !== "patient") form.set("reference", reference);
    if (role === "patient") form.set("next", "/appointments");
    startTransition(async () => {
      await switchView(form);
    });
  }

  if (!actor.demo) return <SignedInAccount name={actor.name} />;

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger
        className="staff-account"
        disabled={pending}
        aria-label={actor.name + ", demo workspace menu"}
      >
        <span className="staff-initials" aria-hidden="true">
          {initials}
        </span>
        <span className="staff-account-copy">
          <strong>{actor.name}</strong>
          <small>Demo workspace</small>
        </span>
        <ChevronDown size={15} aria-hidden="true" />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          className="staff-workspace-menu"
          align="end"
          sideOffset={8}
        >
          <DropdownMenu.Label>Switch demo workspace</DropdownMenu.Label>
          {workspaces
            .filter((item) => item.id !== actor.role)
            .map(({ id, label, icon: Icon }) => (
              <DropdownMenu.Item key={id} onSelect={() => switchTo(id)}>
                <Icon size={16} aria-hidden="true" />
                {label}
              </DropdownMenu.Item>
            ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

const previewNotes: Record<string, string> = {
  "/admin/analytics":
    "Sample report. The charts use illustrative platform data.",
  "/admin/doctors":
    "Sample directory. Changes here last until you leave this page.",
  "/doctor/earnings":
    "Sample statement. The transactions shown are illustrative.",
  "/doctor/settings": "Sample profile. Edits last until you leave this page.",
};

export function StaffLayout({
  actor,
  clinic,
  pro,
  billing,
  governance=false,
  reports=false,
  children,
}: {
  actor: Actor;
  clinic: string | null;
  pro: boolean;
  billing?: {owner:boolean;reviewer:boolean;onboarding?:boolean};
  governance?: boolean;
  reports?: boolean;
  children: React.ReactNode;
}) {
  const path = usePathname();
  const role =
    actor.role === "receptionist"
      ? "receptionist"
      : actor.role === "admin"
        ? "admin"
        : "doctor";
  const note = actor.demo ? previewNotes[path] : undefined;
  const links = navigation[role].filter(({ href }) => {
    if (href==="/admin/analytics") return actor.demo || reports;
    if (href==="/practice/onboarding") return billing?.onboarding;
    if (href==="/practice/verification") return governance && !actor.demo && (actor.role==="doctor" || billing?.owner);
    if (href==="/practice/support") return governance && !actor.demo;
    if (href === "/practice/billing") return billing?.owner;
    if (href === "/finance/subscriptions") return billing?.reviewer;
    return href.startsWith("/practice/") ? !actor.demo : actor.demo || !previewNotes[href];
  });
  if (!actor.demo) links.push({href:"/access/security",label:"Sign-in security",icon:ShieldCheck});
  const nav = links.map(({ href, label, icon: Icon }) => (
    <Link
      key={href}
      href={href}
      prefetch={role === "receptionist" ? false : undefined}
      aria-current={path === href || href === "/practice/billing" && path.startsWith(href+"/") ? "page" : undefined}
    >
      <Icon size={19} aria-hidden="true" />
      {label}
    </Link>
  ));
  const roleLabel =
    role === "receptionist"
      ? "Receptionist"
      : role === "admin"
        ? "Clinic administrator"
        : "Practitioner";
  const activeChildren = (
    <>
      {!actor.demo && <PrivatePageRefresh />}
      {children}
    </>
  );
  const content = note ? (
    <div className="staff-sample">
      <p className="staff-sample-note">{note}</p>
      {activeChildren}
    </div>
  ) : (
    activeChildren
  );
  if (!pro)
    return (
      <ToastProvider>
        <div className="staff-shell">
          <SkipLink target="staff-main" />
          <header className="staff-masthead">
            <div className="staff-container staff-masthead-inner">
              <div className="staff-identity">
                <MedbookBrand href={roleHome[role]} />
                <span className="staff-workspace-name">{roleLabel}</span>
              </div>
              <WorkspaceMenu actor={actor} />
            </div>
          </header>
          <nav aria-label={roleLabel + " navigation"} className="staff-nav">
            <div className="staff-container">{nav}</div>
          </nav>
          <main
            id="staff-main"
            className="staff-main staff-container"
            tabIndex={-1}
          >
            {content}
          </main>
          <footer className="staff-foot">
            <div className="staff-container">
              <span>MedBook Zimbabwe</span>
              <span>Harare time (CAT)</span>
            </div>
          </footer>
        </div>
      </ToastProvider>
    );
  return (
    <ToastProvider>
      <WorkspaceChrome
        product="MedBook Pro"
        home={roleHome[role]}
        context={clinic ?? "Clinic workspace"}
        roleLabel={roleLabel}
        nav={nav}
        account={<WorkspaceMenu actor={actor} />}
      >
        {content}
      </WorkspaceChrome>
    </ToastProvider>
  );
}
