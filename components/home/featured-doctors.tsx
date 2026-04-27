"use client";

import { motion } from "framer-motion";
import Image from "next/image";
import Link from "next/link";
import { useRef } from "react";
import { ChevronLeft, ChevronRight, MapPin, Star, ArrowRight } from "lucide-react";
import { doctors } from "@/lib/mock-data";

export function FeaturedDoctors() {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const list = doctors.slice(0, 6);

  const scroll = (dir: "left" | "right") => {
    const el = scrollerRef.current;
    if (!el) return;
    const amount = el.clientWidth * 0.85;
    el.scrollBy({ left: dir === "left" ? -amount : amount, behavior: "smooth" });
  };

  return (
    <section className="relative py-24 border-t border-white/[0.06]">
      <div className="max-w-7xl mx-auto px-6">
        <div className="flex items-end justify-between mb-10 gap-6 flex-wrap">
          <div>
            <p className="text-xs uppercase tracking-[0.2em] text-accent mb-3">
              Featured doctors
            </p>
            <h2 className="font-display text-4xl md:text-5xl font-bold tracking-tight">
              Top-Rated Doctors
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => scroll("left")}
              aria-label="Previous"
              className="grid place-items-center w-11 h-11 rounded-xl bg-card border border-white/[0.06] hover:border-accent/40 hover:text-accent transition"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <button
              onClick={() => scroll("right")}
              aria-label="Next"
              className="grid place-items-center w-11 h-11 rounded-xl bg-card border border-white/[0.06] hover:border-accent/40 hover:text-accent transition"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div
          ref={scrollerRef}
          className="flex gap-5 overflow-x-auto snap-x snap-mandatory scroll-smooth pb-4 -mx-6 px-6 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {list.map((d, i) => {
            const availableToday = i % 2 === 0; // mock indicator
            return (
              <motion.div
                key={d.id}
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{ duration: 0.4, delay: (i % 4) * 0.06 }}
                className="snap-start shrink-0 w-[78vw] max-w-[300px] sm:w-[300px]"
              >
                <div className="group relative bg-card border border-white/[0.06] rounded-2xl overflow-hidden hover:border-accent/40 transition-all hover:-translate-y-1 h-full flex flex-col">
                  <div className="relative aspect-[4/3] bg-gradient-to-br from-accent/10 via-input to-card overflow-hidden">
                    <Image
                      src={d.avatar}
                      alt={d.name}
                      fill
                      sizes="300px"
                      className="object-cover group-hover:scale-105 transition-transform duration-500"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-card/80 via-transparent to-transparent" />
                    {availableToday && (
                      <div className="absolute top-3 left-3 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/40 backdrop-blur-md text-[11px] font-medium text-emerald-300">
                        <span className="relative flex h-1.5 w-1.5">
                          <span className="absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75 animate-ping" />
                          <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-emerald-400" />
                        </span>
                        Available today
                      </div>
                    )}
                    <div className="absolute top-3 right-3 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-card/70 border border-white/[0.08] backdrop-blur-md text-[11px] font-medium">
                      <Star className="w-3 h-3 fill-accent text-accent" />
                      {d.rating}
                    </div>
                  </div>
                  <div className="p-5 flex flex-col flex-1">
                    <h3 className="font-display font-semibold text-base">
                      {d.name}
                    </h3>
                    <p className="text-xs text-accent font-medium mt-0.5">
                      {d.speciality}
                    </p>
                    <div className="mt-3 flex items-center gap-1.5 text-xs text-white/50">
                      <MapPin className="w-3 h-3" />
                      {d.city} · {d.hospital}
                    </div>
                    <div className="mt-auto pt-5 flex items-center justify-between">
                      <span className="text-xs text-white/40">
                        from <span className="text-white/80 font-medium">${d.consultationFee}</span>
                      </span>
                      <Link
                        href={`/doctors/${d.slug}`}
                        className="inline-flex items-center gap-1 text-sm font-semibold text-accent hover:gap-2 transition-all"
                      >
                        Book Now
                        <ArrowRight className="w-3.5 h-3.5" />
                      </Link>
                    </div>
                  </div>
                </div>
              </motion.div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
