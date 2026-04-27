"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { Stethoscope, MessageCircle, ArrowRight } from "lucide-react";

export function CTA() {
  return (
    <section className="relative py-24 border-t border-white/[0.06]">
      <div className="max-w-7xl mx-auto px-6">
        <div className="grid md:grid-cols-2 gap-5">
          {/* Doctors */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.3 }}
            transition={{ duration: 0.5 }}
            className="relative overflow-hidden rounded-3xl border border-white/[0.06] bg-card p-10 md:p-12 group"
          >
            <div className="absolute -top-32 -right-20 w-[420px] h-[420px] bg-accent/15 blur-[120px] rounded-full pointer-events-none" />
            <div className="relative">
              <div className="grid place-items-center w-12 h-12 rounded-xl bg-accent/10 border border-accent/30 text-accent mb-6">
                <Stethoscope className="w-5 h-5" />
              </div>
              <h3 className="font-display text-3xl md:text-4xl font-bold tracking-tight">
                Are you a doctor? <br />
                <span className="text-accent">Join MedBook.</span>
              </h3>
              <p className="mt-4 text-white/60 max-w-md leading-relaxed">
                Grow your practice with online bookings, integrated payments
                and a beautiful patient dashboard.
              </p>
              <Link
                href="/doctor"
                className="mt-8 inline-flex items-center gap-2 h-11 px-6 rounded-full bg-accent text-black text-sm font-semibold hover:bg-accent-hover transition-all shadow-[0_0_0_1px_rgba(45,212,191,0.4),0_12px_32px_-8px_rgba(45,212,191,0.6)] hover:shadow-[0_0_0_1px_rgba(45,212,191,0.6),0_16px_40px_-8px_rgba(45,212,191,0.75)] active:scale-[0.98]"
              >
                Apply to Join
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </motion.div>

          {/* WhatsApp */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.3 }}
            transition={{ duration: 0.5, delay: 0.1 }}
            className="relative overflow-hidden rounded-3xl border border-white/[0.06] bg-card p-10 md:p-12 group"
          >
            <div className="absolute -top-32 -left-20 w-[420px] h-[420px] bg-emerald-500/10 blur-[120px] rounded-full pointer-events-none" />
            <div className="relative">
              <div className="grid place-items-center w-12 h-12 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 mb-6">
                <MessageCircle className="w-5 h-5" />
              </div>
              <h3 className="font-display text-3xl md:text-4xl font-bold tracking-tight">
                Need help? <br />
                <span className="text-emerald-400">WhatsApp Us.</span>
              </h3>
              <p className="mt-4 text-white/60 max-w-md leading-relaxed">
                Chat with a real human, 7 days a week. We&apos;ll help you find
                the right doctor and confirm your booking.
              </p>
              <a
                href="https://wa.me/263780000000"
                target="_blank"
                rel="noreferrer"
                className="mt-8 inline-flex items-center gap-2 h-11 px-6 rounded-full bg-emerald-500 text-black text-sm font-semibold hover:bg-emerald-400 transition-all shadow-[0_0_0_1px_rgba(16,185,129,0.4),0_12px_32px_-8px_rgba(16,185,129,0.6)] active:scale-[0.98]"
              >
                Chat on WhatsApp
                <ArrowRight className="w-4 h-4" />
              </a>
            </div>
          </motion.div>
        </div>
      </div>
    </section>
  );
}
