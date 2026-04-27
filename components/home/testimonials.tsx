"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import Image from "next/image";
import { Star, Quote } from "lucide-react";
import { testimonials } from "@/lib/mock-data";

const AUTO_MS = 5000;

export function Testimonials() {
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused) return;
    const id = setInterval(() => {
      setActive((a) => (a + 1) % testimonials.length);
    }, AUTO_MS);
    return () => clearInterval(id);
  }, [paused]);

  return (
    <section className="relative py-24 border-t border-white/[0.06]">
      <div className="absolute inset-x-0 top-0 h-[400px] bg-hero-gradient pointer-events-none opacity-50" />
      <div className="relative max-w-7xl mx-auto px-6">
        <div className="text-center max-w-2xl mx-auto mb-14">
          <p className="text-xs uppercase tracking-[0.2em] text-accent mb-3">
            Loved across Zimbabwe
          </p>
          <h2 className="font-display text-4xl md:text-5xl font-bold tracking-tight">
            What patients are saying
          </h2>
        </div>

        {/* Desktop: 3-up grid (always visible) */}
        <div className="hidden md:grid md:grid-cols-3 gap-5">
          {testimonials.map((t, i) => (
            <TestimonialCard key={t.id} t={t} highlight={i === active} />
          ))}
        </div>

        {/* Mobile: carousel */}
        <div
          className="md:hidden relative"
          onMouseEnter={() => setPaused(true)}
          onMouseLeave={() => setPaused(false)}
          onTouchStart={() => setPaused(true)}
          onTouchEnd={() => setPaused(false)}
        >
          <div className="relative h-[280px]">
            <AnimatePresence mode="wait">
              <motion.div
                key={active}
                initial={{ opacity: 0, x: 24 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -24 }}
                transition={{ duration: 0.4 }}
                className="absolute inset-0"
              >
                <TestimonialCard t={testimonials[active]} highlight />
              </motion.div>
            </AnimatePresence>
          </div>

          <div className="mt-6 flex items-center justify-center gap-2">
            {testimonials.map((_, i) => (
              <button
                key={i}
                onClick={() => setActive(i)}
                aria-label={`Go to slide ${i + 1}`}
                className={`h-1.5 rounded-full transition-all ${
                  i === active ? "w-8 bg-accent" : "w-1.5 bg-white/20"
                }`}
              />
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

function TestimonialCard({
  t,
  highlight,
}: {
  t: (typeof testimonials)[number];
  highlight?: boolean;
}) {
  return (
    <figure
      className={`relative bg-card border rounded-2xl p-7 h-full transition-all ${
        highlight
          ? "border-accent/40 shadow-[0_0_40px_-10px_rgba(45,212,191,0.35)]"
          : "border-white/[0.06]"
      }`}
    >
      <Quote className="absolute top-6 right-6 w-8 h-8 text-accent/20" />
      <div className="flex items-center gap-1 mb-4">
        {Array.from({ length: t.rating }).map((_, j) => (
          <Star key={j} className="w-3.5 h-3.5 fill-accent text-accent" />
        ))}
      </div>
      <blockquote className="text-sm leading-relaxed text-white/90">
        &ldquo;{t.quote}&rdquo;
      </blockquote>
      <figcaption className="mt-6 pt-5 border-t border-white/[0.06] flex items-center gap-3">
        <div className="relative w-10 h-10 rounded-full overflow-hidden bg-input">
          <Image
            src={t.avatar}
            alt={t.name}
            fill
            sizes="40px"
            className="object-cover"
          />
        </div>
        <div>
          <p className="text-sm font-medium">{t.name}</p>
          <p className="text-xs text-white/50">{t.role}</p>
        </div>
      </figcaption>
    </figure>
  );
}
