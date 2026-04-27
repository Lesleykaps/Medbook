"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Menu, X } from "lucide-react";
import { cn } from "@/lib/utils";

const links = [
  { href: "/doctors", label: "Find Doctors" },
  { href: "/#how", label: "How It Works" },
  { href: "/#about", label: "About" },
];

function PulseLogo() {
  return (
    <Link href="/" className="flex items-center gap-2.5 group">
      <span className="relative flex h-2.5 w-2.5">
        <span className="absolute inline-flex h-full w-full rounded-full bg-accent opacity-75 animate-ping" />
        <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-accent shadow-[0_0_12px_rgba(45,212,191,0.8)]" />
      </span>
      <span className="font-display font-bold text-[17px] tracking-tight text-white">
        MedBook
      </span>
    </Link>
  );
}

export function Navbar() {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll);
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header
      className={cn(
        "fixed top-0 inset-x-0 z-50 transition-all duration-300",
        "bg-[#09090B] border-b border-white/[0.06]",
        scrolled && "bg-[#09090B]/85 backdrop-blur-xl"
      )}
    >
      <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between">
        <PulseLogo />

        {/* desktop nav */}
        <nav className="hidden md:flex items-center gap-1 absolute left-1/2 -translate-x-1/2">
          {links.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className="px-4 py-2 text-sm text-white/70 hover:text-white transition-colors"
            >
              {l.label}
            </Link>
          ))}
        </nav>

        <div className="hidden md:flex items-center gap-5">
          <Link
            href="/admin"
            className="text-sm text-white/70 hover:text-white transition-colors"
          >
            Log In
          </Link>
          <Link
            href="/doctors"
            className="inline-flex items-center h-9 px-5 rounded-full bg-accent text-black text-sm font-semibold hover:bg-accent-hover transition-all shadow-[0_0_0_1px_rgba(45,212,191,0.4),0_8px_24px_-8px_rgba(45,212,191,0.6)] hover:shadow-[0_0_0_1px_rgba(45,212,191,0.6),0_12px_32px_-8px_rgba(45,212,191,0.7)] active:scale-[0.98]"
          >
            Book Now
          </Link>
        </div>

        {/* mobile right */}
        <div className="flex md:hidden items-center gap-2">
          <Link
            href="/doctors"
            className="inline-flex items-center h-9 px-4 rounded-full bg-accent text-black text-xs font-semibold hover:bg-accent-hover shadow-[0_0_0_1px_rgba(45,212,191,0.4),0_8px_24px_-8px_rgba(45,212,191,0.6)]"
          >
            Book Now
          </Link>
          <button
            aria-label="Menu"
            onClick={() => setOpen((v) => !v)}
            className="grid place-items-center w-10 h-10 rounded-xl text-white/80 hover:text-white"
          >
            {open ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {open && (
        <div className="md:hidden border-t border-white/[0.06] bg-[#09090B]">
          <div className="px-6 py-4 flex flex-col gap-1">
            {links.map((l) => (
              <Link
                key={l.href}
                href={l.href}
                onClick={() => setOpen(false)}
                className="px-3 py-3 text-sm text-white/80 hover:text-white rounded-lg hover:bg-white/5"
              >
                {l.label}
              </Link>
            ))}
            <Link
              href="/admin"
              onClick={() => setOpen(false)}
              className="px-3 py-3 text-sm text-white/80 hover:text-white rounded-lg hover:bg-white/5"
            >
              Log In
            </Link>
          </div>
        </div>
      )}
    </header>
  );
}
