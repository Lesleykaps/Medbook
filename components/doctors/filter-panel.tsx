"use client";

import { Check } from "lucide-react";
import { specialities, doctors } from "@/lib/data";
import type { Availability, AppointmentType, Gender } from "@/lib/data";

export type Filters = {
  specialities: string[]; // ids
  city: string; // "Anywhere" or specific
  availability: "any" | "today" | "this-week" | "next-7";
  minRating: 0 | 3 | 4 | 4.5;
  gender: "any" | Gender;
  types: AppointmentType[];
};

export const defaultFilters: Filters = {
  specialities: [],
  city: "Anywhere",
  availability: "any",
  minRating: 0,
  gender: "any",
  types: [],
};

const cities = Array.from(new Set(doctors.map((d) => d.city))).sort();
const cityOptions = ["Anywhere", ...cities];

export function FilterPanel({
  filters,
  onChange,
  onClear,
}: {
  filters: Filters;
  onChange: (next: Filters) => void;
  onClear: () => void;
}) {
  const set = <K extends keyof Filters>(key: K, value: Filters[K]) =>
    onChange({ ...filters, [key]: value });

  const toggleSpec = (id: string) => {
    const has = filters.specialities.includes(id);
    set(
      "specialities",
      has ? filters.specialities.filter((x) => x !== id) : [...filters.specialities, id]
    );
  };

  const toggleType = (t: AppointmentType) => {
    const has = filters.types.includes(t);
    set("types", has ? filters.types.filter((x) => x !== t) : [...filters.types, t]);
  };

  return (
    <div className="space-y-7">
      <div className="flex items-center justify-between">
        <h3 className="font-display text-sm font-semibold uppercase tracking-wider text-white/80">
          Filters
        </h3>
        <button
          onClick={onClear}
          className="text-xs text-accent hover:underline"
        >
          Clear all
        </button>
      </div>

      {/* Speciality */}
      <Section title="Speciality">
        <ul className="space-y-2.5">
          {specialities.map((s) => {
            const checked = filters.specialities.includes(s.id);
            return (
              <li key={s.id}>
                <label className="flex items-center gap-3 cursor-pointer group">
                  <span
                    className={`grid place-items-center w-4 h-4 rounded-[5px] border transition ${
                      checked
                        ? "bg-accent border-accent"
                        : "bg-input border-white/15 group-hover:border-accent/50"
                    }`}
                  >
                    {checked && <Check className="w-3 h-3 text-black" strokeWidth={3} />}
                  </span>
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleSpec(s.id)}
                    className="sr-only"
                  />
                  <span className="text-sm text-white/80 flex-1">{s.name}</span>
                  <span className="text-xs text-white/40">{s.count}</span>
                </label>
              </li>
            );
          })}
        </ul>
      </Section>

      {/* Location */}
      <Section title="Location">
        <select
          value={filters.city}
          onChange={(e) => set("city", e.target.value)}
          className="w-full h-10 px-3 rounded-lg bg-input border border-white/[0.06] text-sm focus:outline-none focus:border-accent/50 cursor-pointer appearance-none"
        >
          {cityOptions.map((c) => (
            <option key={c} value={c} className="bg-card">
              {c}
            </option>
          ))}
        </select>
      </Section>

      {/* Availability */}
      <Section title="Availability">
        <RadioGroup
          name="availability"
          value={filters.availability}
          onChange={(v) => set("availability", v as Filters["availability"])}
          options={[
            { value: "any", label: "Any time" },
            { value: "today", label: "Today" },
            { value: "this-week", label: "This week" },
            { value: "next-7", label: "Next 7 days" },
          ]}
        />
      </Section>

      {/* Rating */}
      <Section title="Minimum rating">
        <RadioGroup
          name="rating"
          value={String(filters.minRating)}
          onChange={(v) => set("minRating", Number(v) as Filters["minRating"])}
          options={[
            { value: "0", label: "Any rating" },
            { value: "3", label: "3.0+" },
            { value: "4", label: "4.0+" },
            { value: "4.5", label: "4.5+" },
          ]}
        />
      </Section>

      {/* Gender */}
      <Section title="Gender preference">
        <RadioGroup
          name="gender"
          value={filters.gender}
          onChange={(v) => set("gender", v as Filters["gender"])}
          options={[
            { value: "any", label: "Any" },
            { value: "female", label: "Female" },
            { value: "male", label: "Male" },
          ]}
        />
      </Section>

      {/* Type */}
      <Section title="Consultation type">
        <div className="grid grid-cols-2 gap-2">
          {(["In-person", "Online"] as AppointmentType[]).map((t) => {
            const active = filters.types.includes(t);
            return (
              <button
                key={t}
                type="button"
                onClick={() => toggleType(t)}
                className={`h-10 rounded-lg text-sm font-medium border transition ${
                  active
                    ? "bg-accent/10 border-accent/50 text-accent"
                    : "bg-input border-white/[0.06] text-white/70 hover:border-white/20"
                }`}
              >
                {t}
              </button>
            );
          })}
        </div>
      </Section>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="text-[11px] font-semibold uppercase tracking-wider text-white/50 mb-3">
        {title}
      </p>
      {children}
    </div>
  );
}

function RadioGroup({
  name,
  value,
  onChange,
  options,
}: {
  name: string;
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
}) {
  return (
    <ul className="space-y-2">
      {options.map((o) => {
        const checked = value === o.value;
        return (
          <li key={o.value}>
            <label className="flex items-center gap-3 cursor-pointer group">
              <span
                className={`grid place-items-center w-4 h-4 rounded-full border transition ${
                  checked
                    ? "border-accent"
                    : "border-white/15 group-hover:border-accent/50"
                }`}
              >
                {checked && <span className="w-2 h-2 rounded-full bg-accent" />}
              </span>
              <input
                type="radio"
                name={name}
                checked={checked}
                onChange={() => onChange(o.value)}
                className="sr-only"
              />
              <span className="text-sm text-white/80">{o.label}</span>
            </label>
          </li>
        );
      })}
    </ul>
  );
}
