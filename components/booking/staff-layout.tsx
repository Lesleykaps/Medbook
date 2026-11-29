"use client";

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
  MapPin,
  Settings2,
  Stethoscope,
  UserRound,
  Wallet,
} from "lucide-react";
import { switchView } from "@/app/booking-actions";
import { SignedInAccount } from "./signed-in-account";
import { MedbookBrand } from "@/components/booking/brand";
import { ToastProvider } from "@/components/doctor/toast";
import { roleHome, type Actor, type Role } from "@/lib/booking/types";
import "@/app/staff-design.css";

const navigation = {
  doctor: [
    { href: "/doctor/schedule", label: "My schedule", icon: CalendarDays },
    { href: "/doctor/availability", label: "Availability", icon: CalendarClock },
    { href: "/doctor/earnings", label: "Earnings", icon: Wallet },
    { href: "/doctor/settings", label: "Settings", icon: Settings2 },
  ],
  admin: [
    { href: "/admin/appointments", label: "Appointments", icon: ClipboardList },
    { href: "/admin/availability", label: "Availability", icon: CalendarClock },
    { href: "/admin/doctors", label: "Doctors", icon: Stethoscope },
    { href: "/admin/analytics", label: "Analytics", icon: ChartNoAxesCombined },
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

  if (!actor.demo)
    return <SignedInAccount name={actor.name} />;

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
  children,
}: {
  actor: Actor;
  children: React.ReactNode;
}) {
  const path = usePathname();
  const role = actor.role === "admin" ? "admin" : "doctor";
  const title = role === "admin" ? "Admin workspace" : "Doctor workspace";
  const note = previewNotes[path];

  return (
    <ToastProvider>
      <div className="staff-shell">
        <a className="staff-skip" href="#staff-main">
          Skip to content
        </a>
        <header className="staff-masthead">
          <div className="staff-container staff-masthead-inner">
            <div className="staff-identity">
              <MedbookBrand href={roleHome[role]} />
              <span className="staff-workspace-name">{title}</span>
            </div>
            <WorkspaceMenu actor={actor} />
          </div>
        </header>
        <nav aria-label={title + " navigation"} className="staff-nav">
          <div className="staff-container">
            {navigation[role].filter(({ href }) => actor.demo || !previewNotes[href]).map(({ href, label, icon: Icon }) => (
              <Link
                key={href}
                href={href}
                aria-current={path === href ? "page" : undefined}
              >
                <Icon size={16} aria-hidden="true" />
                {label}
              </Link>
            ))}
          </div>
        </nav>
        <main
          id="staff-main"
          className="staff-main staff-container"
          tabIndex={-1}
        >
          {note ? (
            <div className="staff-sample">
              <p className="staff-sample-note">{note}</p>
              {children}
            </div>
          ) : (
            children
          )}
        </main>
        <footer className="staff-foot">
          <div className="staff-container">
            <span>MedBook Zimbabwe</span>
            <span>
              <MapPin size={14} /> Central Africa Time (UTC+2)
            </span>
          </div>
        </footer>
      </div>
    </ToastProvider>
  );
}
