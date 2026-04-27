"use client";

import { motion } from "framer-motion";
import { Search, MapPin, ArrowRight } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

const cities = ["Anywhere", "Harare", "Bulawayo", "Mutare", "Gweru", "Masvingo", "Kwekwe"];

const popular = [
  "General Practitioner",
  "Dentist",
  "Gynaecologist",
  "Paediatrician",
  "Eye Specialist",
];

export function Hero() {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [city, setCity] = useState("Anywhere");

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (city && city !== "Anywhere") params.set("city", city);
    router.push(`/doctors${params.toString() ? `?${params}` : ""}`);
  };

  const goWith = (term: string) => {
    router.push(`/doctors?q=${encodeURIComponent(term)}`);
  };

  return (
    <section className="relative min-h-[80vh] flex items-center pt-28 pb-16 overflow-hidden">
      {/* ambient bg */}
      <div className="absolute inset-0 grid-bg pointer-events-none" />
      <div className="absolute -top-40 left-1/2 -translate-x-1/2 w-[1100px] h-[600px] bg-hero-gradient pointer-events-none" />
      <div className="absolute top-32 right-0 w-[420px] h-[420px] bg-accent/10 blur-[140px] rounded-full pointer-events-none" />
      <div className="absolute bottom-0 left-0 w-[420px] h-[420px] bg-accent/[0.06] blur-[140px] rounded-full pointer-events-none" />

      <div className="relative max-w-7xl mx-auto px-6 w-full">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6 }}
          className="max-w-4xl mx-auto text-center"
        >
          {/* eyebrow */}
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-accent/10 border border-accent/30 text-xs font-medium text-accent mb-7">
            <span className="relative flex h-1.5 w-1.5">
              <span className="absolute inline-flex h-full w-full rounded-full bg-accent opacity-75 animate-ping" />
              <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-accent" />
            </span>
            Zimbabwe&apos;s #1 Doctor Booking Platform
          </div>

          {/* headline */}
          <h1 className="font-display font-bold tracking-tight leading-[1.05] text-[36px] md:text-[64px]">
            Find a Doctor.
            <br />
            <span className="text-accent">Book in Seconds.</span>
          </h1>

          {/* subheadline */}
          <p className="mt-6 text-base md:text-lg text-white/60 max-w-2xl mx-auto leading-relaxed">
            Search 200+ verified doctors across Zimbabwe. Book appointments
            instantly — no phone calls, no waiting rooms.
          </p>
        </motion.div>

        {/* Search bar */}
        <motion.form
          onSubmit={submit}
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.15 }}
          className="mt-10 max-w-4xl mx-auto"
        >
          <div
            className="bg-card rounded-[16px] p-2 grid grid-cols-1 md:grid-cols-[1.4fr_1fr_auto] gap-2"
            style={{
              boxShadow:
                "0 0 0 1px rgba(255,255,255,0.04), 0 0 60px -10px rgba(45,212,191,0.25), 0 24px 64px -24px rgba(0,0,0,0.6)",
            }}
          >
            <div className="flex items-center gap-3 px-4 h-14 rounded-xl bg-input border border-transparent focus-within:border-accent/50 transition">
              <Search className="w-4 h-4 text-white/40 shrink-0" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search doctors, specialities or symptoms"
                className="bg-transparent outline-none text-sm w-full placeholder:text-white/40"
              />
            </div>
            <div className="flex items-center gap-3 px-4 h-14 rounded-xl bg-input border border-transparent focus-within:border-accent/50 transition">
              <MapPin className="w-4 h-4 text-white/40 shrink-0" />
              <select
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="bg-transparent outline-none text-sm w-full appearance-none cursor-pointer"
              >
                {cities.map((c) => (
                  <option key={c} value={c} className="bg-card">
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="submit"
              className="h-14 px-6 rounded-xl bg-accent text-black font-semibold text-sm inline-flex items-center justify-center gap-2 hover:bg-accent-hover transition-all shadow-[0_0_0_1px_rgba(45,212,191,0.4),0_12px_32px_-8px_rgba(45,212,191,0.7)] hover:shadow-[0_0_0_1px_rgba(45,212,191,0.6),0_16px_40px_-8px_rgba(45,212,191,0.85)] active:scale-[0.98]"
            >
              Search Doctors
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          {/* popular pills */}
          <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
            <span className="text-xs text-white/40 mr-1">Popular:</span>
            {popular.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => goWith(p)}
                className="px-3.5 py-1.5 rounded-full text-xs text-white/70 bg-card border border-white/[0.06] hover:border-accent/40 hover:text-accent transition-all"
              >
                {p}
              </button>
            ))}
          </div>
        </motion.form>
      </div>
    </section>
  );
}
