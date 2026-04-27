"use client";

import { Bell, Menu, Search } from "lucide-react";
import { getDoctorById } from "@/lib/data";

export function DoctorTopbar({
  onMenu,
  title,
}: {
  onMenu: () => void;
  title?: string;
}) {
  const d = getDoctorById("d1")!;
  return (
    <header className="sticky top-0 z-30 h-16 bg-[#09090B]/80 backdrop-blur-xl border-b border-white/[0.06]">
      <div className="h-full px-4 md:px-8 flex items-center gap-4">
        <button
          onClick={onMenu}
          aria-label="Open menu"
          className="md:hidden grid place-items-center w-9 h-9 rounded-lg hover:bg-input"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div className="min-w-0 flex-1">
          <p className="text-[11px] uppercase tracking-wider text-white/40">
            Dashboard
          </p>
          <h1 className="font-display font-semibold text-sm md:text-base truncate">
            {title ?? "Welcome back"}, {d.name.replace(/^Dr\.?\s+/, "Dr. ")}
          </h1>
        </div>

        {/* Search (desktop) */}
        <div className="hidden lg:flex items-center gap-2 h-10 w-72 px-3.5 rounded-lg bg-[#111113] border border-white/[0.06] focus-within:border-accent/40 transition">
          <Search className="w-4 h-4 text-white/40" />
          <input
            placeholder="Search patients, appointments…"
            className="flex-1 bg-transparent outline-none text-sm placeholder:text-white/40"
          />
          <kbd className="hidden xl:inline-flex items-center text-[10px] text-white/40 border border-white/[0.06] rounded px-1.5 py-0.5 font-mono">
            ⌘K
          </kbd>
        </div>

        {/* Notifications */}
        <button
          aria-label="Notifications"
          className="relative grid place-items-center w-10 h-10 rounded-lg bg-[#111113] border border-white/[0.06] hover:border-accent/40 transition"
        >
          <Bell className="w-4 h-4 text-white/80" />
          <span className="absolute top-2 right-2 w-2 h-2 rounded-full bg-accent shadow-[0_0_8px_rgba(45,212,191,0.8)]" />
        </button>

        {/* Avatar */}
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-full bg-gradient-to-br from-teal-400/60 to-cyan-500/40 grid place-items-center font-display font-bold text-sm text-white shadow-[inset_0_0_0_1px_rgba(255,255,255,0.15)]">
            {d.avatar}
          </div>
          <div className="hidden md:block min-w-0">
            <p className="text-xs font-semibold text-white truncate">
              {d.name}
            </p>
            <p className="text-[11px] text-white/50 truncate">{d.speciality}</p>
          </div>
        </div>
      </div>
    </header>
  );
}
