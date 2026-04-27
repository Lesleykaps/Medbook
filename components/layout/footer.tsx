import Link from "next/link";
import { Twitter, Instagram, Facebook } from "lucide-react";

export function Footer() {
  return (
    <footer className="border-t border-border bg-card/30 mt-24">
      <div className="max-w-7xl mx-auto px-6 py-14">
        <div className="grid md:grid-cols-4 gap-10">
          <div className="md:col-span-2 space-y-4">
            <Link href="/" className="flex items-center gap-2.5">
              <span className="relative flex h-2.5 w-2.5">
                <span className="absolute inline-flex h-full w-full rounded-full bg-accent opacity-75 animate-ping" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-accent shadow-[0_0_12px_rgba(45,212,191,0.8)]" />
              </span>
              <span className="font-display font-bold text-base text-white">
                MedBook
              </span>
            </Link>
            <p className="text-sm text-subtle max-w-sm leading-relaxed">
              Zimbabwe&apos;s modern way to find verified doctors, see live
              availability and book in seconds — pay with EcoCash, OneMoney
              or cash.
            </p>
            <div className="flex items-center gap-3 pt-2">
              {[Twitter, Instagram, Facebook].map((Icon, i) => (
                <a
                  key={i}
                  href="#"
                  aria-label="social"
                  className="grid place-items-center w-9 h-9 rounded-lg bg-input border border-border text-subtle hover:text-accent hover:border-accent/40 transition"
                >
                  <Icon className="w-4 h-4" />
                </a>
              ))}
            </div>
          </div>

          <div>
            <h4 className="font-display text-sm font-semibold mb-4">Patients</h4>
            <ul className="space-y-2.5 text-sm text-subtle">
              <li><Link href="/doctors" className="hover:text-foreground">Find a doctor</Link></li>
              <li><Link href="/#specialities" className="hover:text-foreground">Specialities</Link></li>
              <li><Link href="/#how" className="hover:text-foreground">How it works</Link></li>
              <li><Link href="/" className="hover:text-foreground">Help center</Link></li>
            </ul>
          </div>

          <div>
            <h4 className="font-display text-sm font-semibold mb-4">For Doctors</h4>
            <ul className="space-y-2.5 text-sm text-subtle">
              <li><Link href="/doctor" className="hover:text-foreground">Doctor dashboard</Link></li>
              <li><Link href="/doctor" className="hover:text-foreground">Join MedBook</Link></li>
              <li><Link href="/admin" className="hover:text-foreground">Admin panel</Link></li>
              <li><Link href="/" className="hover:text-foreground">Pricing</Link></li>
            </ul>
          </div>
        </div>

        <div className="mt-12 pt-6 border-t border-border flex flex-col sm:flex-row items-center sm:justify-between gap-3 text-xs text-subtle text-center sm:text-left">
          <p>© {new Date().getFullYear()} MedBook Zimbabwe. All rights reserved.</p>
          <p>
            Website by{" "}
            <a
              href="https://kapsmedia.co.zw"
              target="_blank"
              rel="noreferrer"
              className="text-accent hover:underline font-medium"
            >
              Kaps Media
            </a>{" "}
            · kapsmedia.co.zw
          </p>
        </div>
      </div>
    </footer>
  );
}
