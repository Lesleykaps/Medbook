"use client";

import { motion } from "framer-motion";
import { Search, CalendarClock, CheckCircle2 } from "lucide-react";

const steps = [
  {
    n: 1,
    icon: Search,
    title: "Search",
    desc: "Browse 200+ verified doctors. Filter by speciality, city or language to find the right one.",
  },
  {
    n: 2,
    icon: CalendarClock,
    title: "Choose a Time",
    desc: "See real-time availability and pick the slot that works for you — today, tomorrow, this week.",
  },
  {
    n: 3,
    icon: CheckCircle2,
    title: "Confirm",
    desc: "Pay with EcoCash, OneMoney or cash. Get instant confirmation by SMS and email.",
  },
];

export function HowItWorks() {
  return (
    <section id="how" className="relative py-24 border-t border-white/[0.06]">
      <div className="max-w-7xl mx-auto px-6">
        <div className="text-center max-w-2xl mx-auto mb-16">
          <p className="text-xs uppercase tracking-[0.2em] text-accent mb-3">
            How it works
          </p>
          <h2 className="font-display text-4xl md:text-5xl font-bold tracking-tight">
            Book an appointment in{" "}
            <span className="text-accent">3 easy steps</span>
          </h2>
        </div>

        <div className="relative">
          {/* dotted connecting line (desktop) */}
          <div
            aria-hidden
            className="hidden md:block absolute top-[88px] left-[16.66%] right-[16.66%] h-px"
            style={{
              backgroundImage:
                "linear-gradient(to right, rgba(45,212,191,0.5) 0 6px, transparent 6px 14px)",
              backgroundSize: "14px 1px",
              backgroundRepeat: "repeat-x",
            }}
          />

          <div className="grid md:grid-cols-3 gap-5">
            {steps.map((s, i) => {
              const Icon = s.icon;
              return (
                <motion.div
                  key={s.n}
                  initial={{ opacity: 0, y: 20 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.3 }}
                  transition={{ duration: 0.5, delay: i * 0.12 }}
                  className="relative bg-card border border-white/[0.06] rounded-2xl p-7 hover:border-accent/40 transition-colors group"
                >
                  {/* numbered teal circle */}
                  <div className="relative mx-auto md:mx-0 grid place-items-center w-14 h-14 rounded-full bg-accent text-black font-display font-bold text-xl shadow-[0_0_0_6px_rgba(45,212,191,0.12),0_0_24px_rgba(45,212,191,0.45)]">
                    {s.n}
                  </div>
                  <div className="mt-6 flex items-center gap-2 text-white/40">
                    <Icon className="w-4 h-4" />
                    <span className="text-xs uppercase tracking-wider">
                      Step {s.n}
                    </span>
                  </div>
                  <h3 className="mt-2 font-display text-2xl font-semibold">
                    {s.title}
                  </h3>
                  <p className="mt-3 text-sm text-white/60 leading-relaxed">
                    {s.desc}
                  </p>
                </motion.div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
