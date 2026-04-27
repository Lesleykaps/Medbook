"use client";

import { motion } from "framer-motion";
import Link from "next/link";
import * as Icons from "lucide-react";
import { ArrowUpRight } from "lucide-react";
import { specialities } from "@/lib/mock-data";

export function SpecialitiesGrid() {
  return (
    <section
      id="specialities"
      className="relative py-24 border-t border-white/[0.06]"
    >
      <div className="max-w-7xl mx-auto px-6">
        <div className="text-center max-w-2xl mx-auto mb-14">
          <p className="text-xs uppercase tracking-[0.2em] text-accent mb-3">
            Specialities
          </p>
          <h2 className="font-display text-4xl md:text-5xl font-bold tracking-tight">
            Care for every concern
          </h2>
          <p className="mt-4 text-white/60">
            From everyday check-ups to specialist care — find the right doctor.
          </p>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {specialities.map((s, i) => {
            // @ts-expect-error - dynamic icon lookup
            const Icon = (Icons[s.icon] ?? Icons.Stethoscope) as React.ComponentType<{
              className?: string;
            }>;
            return (
              <motion.div
                key={s.id}
                initial={{ opacity: 0, y: 16 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{ duration: 0.4, delay: (i % 4) * 0.06 }}
              >
                <Link
                  href={`/doctors?speciality=${s.id}`}
                  className="group relative block bg-card border border-white/[0.06] rounded-2xl p-6 hover:border-accent/40 transition-all hover:-translate-y-1 overflow-hidden h-full"
                >
                  <div className="absolute -right-10 -top-10 w-32 h-32 bg-accent/0 group-hover:bg-accent/10 blur-2xl transition-all" />
                  <div className="relative">
                    <div className="grid place-items-center w-12 h-12 rounded-xl bg-input border border-white/[0.06] text-accent mb-5 group-hover:bg-accent/10 group-hover:border-accent/30 transition">
                      <Icon className="w-5 h-5" />
                    </div>
                    <h3 className="font-display font-semibold text-base">
                      {s.name}
                    </h3>
                    <p className="mt-1 text-xs text-white/50">
                      {s.doctorCount} doctors
                    </p>
                    <ArrowUpRight className="absolute top-0 right-0 w-4 h-4 text-accent opacity-0 -translate-x-1 translate-y-1 group-hover:opacity-100 group-hover:translate-x-0 group-hover:translate-y-0 transition-all" />
                  </div>
                </Link>
              </motion.div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
