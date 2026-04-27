"use client";

import { Search, MapPin } from "lucide-react";

const cities = ["Anywhere", "Harare", "Bulawayo", "Mutare", "Borrowdale", "Avondale"];

export function StickySearch({
  q,
  city,
  onQ,
  onCity,
  onSubmit,
}: {
  q: string;
  city: string;
  onQ: (v: string) => void;
  onCity: (v: string) => void;
  onSubmit: () => void;
}) {
  return (
    <div className="sticky top-16 z-30 bg-[#09090B]/85 backdrop-blur-xl border-b border-white/[0.06]">
      <div className="max-w-7xl mx-auto px-6 py-3">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSubmit();
          }}
          className="grid grid-cols-1 md:grid-cols-[1.4fr_1fr_auto] gap-2"
        >
          <div className="flex items-center gap-3 px-4 h-11 rounded-xl bg-card border border-white/[0.06] focus-within:border-accent/50 transition">
            <Search className="w-4 h-4 text-white/40 shrink-0" />
            <input
              value={q}
              onChange={(e) => onQ(e.target.value)}
              placeholder="Search doctors, specialities or symptoms"
              className="bg-transparent outline-none text-sm w-full placeholder:text-white/40"
            />
          </div>
          <div className="flex items-center gap-3 px-4 h-11 rounded-xl bg-card border border-white/[0.06] focus-within:border-accent/50 transition">
            <MapPin className="w-4 h-4 text-white/40 shrink-0" />
            <select
              value={city}
              onChange={(e) => onCity(e.target.value)}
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
            className="h-11 px-5 rounded-xl bg-accent text-black font-semibold text-sm hover:bg-accent-hover transition shadow-[0_0_0_1px_rgba(45,212,191,0.4),0_8px_24px_-8px_rgba(45,212,191,0.6)] active:scale-[0.98]"
          >
            Search
          </button>
        </form>
      </div>
    </div>
  );
}
