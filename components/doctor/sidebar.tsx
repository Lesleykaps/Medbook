"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  CalendarDays,
  Users,
  Clock,
  Wallet,
  Settings,
  LogOut,
  ArrowLeftRight,
  X,
} from "lucide-react";
import { getDoctorById } from "@/lib/data";

const NAV = [
  { href: "/doctor", label: "Overview", icon: LayoutDashboard, exact: true },
  { href: "/doctor/appointments", label: "Appointments", icon: CalendarDays },
  { href: "/doctor/patients", label: "Patients", icon: Users },
  { href: "/doctor/schedule", label: "Schedule", icon: Clock },
  { href: "/doctor/earnings", label: "Earnings", icon: Wallet },
  { href: "/doctor/settings", label: "Settings", icon: Settings },
];

export function DoctorSidebar({
  mobileOpen,
  onMobileClose,
}: {
  mobileOpen: boolean;
  onMobileClose: () => void;
}) {
  return (
    <>
      {/* Backdrop (mobile) */}
      {mobileOpen && (
        <button
          aria-label="Close menu"
          onClick={onMobileClose}
          className="md:hidden fixed inset-0 z-40 bg-black/60 backdrop-blur-sm"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-50 w-[240px] bg-[#111113] border-r border-white/[0.06] flex flex-col transition-transform duration-200 md:translate-x-0 ${
          mobileOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0"
        }`}
      >
        {/* Logo */}
        <div className="h-16 px-5 flex items-center justify-between border-b border-white/[0.06] shrink-0">
          <Link href="/" className="flex items-center gap-2">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full rounded-full bg-accent opacity-75 animate-ping" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-accent shadow-[0_0_10px_rgba(45,212,191,0.8)]" />
            </span>
            <span className="font-display font-bold text-sm text-white">
              MedBook
            </span>
          </Link>
          <button
            onClick={onMobileClose}
            aria-label="Close"
            className="md:hidden grid place-items-center w-8 h-8 rounded-lg hover:bg-input"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Doctor info */}
        <DoctorCard />

        {/* Nav */}
        <nav className="flex-1 px-3 pt-2 overflow-y-auto">
          <ul className="space-y-0.5">
            {NAV.map((item) => (
              <li key={item.href}>
                <NavItem {...item} onNavigate={onMobileClose} />
              </li>
            ))}
          </ul>
        </nav>

        {/* Bottom */}
        <div className="p-3 border-t border-white/[0.06] shrink-0 space-y-1">
          <Link
            href="/"
            onClick={onMobileClose}
            className="flex items-center gap-3 h-10 px-3 rounded-lg text-sm text-white/70 hover:bg-input hover:text-white transition"
          >
            <ArrowLeftRight className="w-4 h-4" />
            Switch to Patient View
          </Link>
          <button
            type="button"
            className="w-full flex items-center gap-3 h-10 px-3 rounded-lg text-sm text-white/70 hover:bg-red-500/10 hover:text-red-300 transition"
          >
            <LogOut className="w-4 h-4" />
            Log Out
          </button>
        </div>
      </aside>
    </>
  );
}

function NavItem({
  href,
  label,
  icon: Icon,
  exact,
  onNavigate,
}: {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  exact?: boolean;
  onNavigate: () => void;
}) {
  const pathname = usePathname();
  const active = exact ? pathname === href : pathname.startsWith(href);
  return (
    <Link
      href={href}
      onClick={onNavigate}
      className={`relative flex items-center gap-3 h-10 px-3 rounded-lg text-sm font-medium transition ${
        active
          ? "bg-[#1A1A1D] text-accent"
          : "text-white/70 hover:text-white hover:bg-white/[0.03]"
      }`}
    >
      {active && (
        <span className="absolute left-0 top-1.5 bottom-1.5 w-0.5 rounded-r bg-accent" />
      )}
      <Icon className="w-4 h-4" />
      {label}
    </Link>
  );
}

function DoctorCard() {
  const d = getDoctorById("d1")!;
  return (
    <div className="px-4 py-4 border-b border-white/[0.06]">
      <div className="flex items-center gap-3">
        <div className="w-9 h-9 rounded-full bg-gradient-to-br from-teal-400/60 to-cyan-500/40 grid place-items-center font-display font-bold text-sm text-white shadow-[inset_0_0_0_1px_rgba(255,255,255,0.15)]">
          {d.avatar}
        </div>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-white truncate">{d.name}</p>
          <p className="text-[11px] text-accent truncate">{d.speciality}</p>
        </div>
      </div>
    </div>
  );
}
