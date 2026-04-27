"use client";

import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Clock, Info } from "lucide-react";
import type { Doctor } from "@/lib/data";
import { BookingDrawer, type SelectedSlot } from "./booking-drawer";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
type DayKey = (typeof DAYS)[number];

const SLOTS_PER_DAY: Record<DayKey, string[]> = {
  Mon: makeSlots(8, 17),
  Tue: makeSlots(8, 17),
  Wed: makeSlots(8, 17),
  Thu: makeSlots(8, 17),
  Fri: makeSlots(8, 17),
  Sat: makeSlots(8, 13),
  Sun: [],
};

function makeSlots(startHour: number, endHour: number) {
  const out: string[] = [];
  for (let m = startHour * 60; m < endHour * 60; m += 30) {
    const h = Math.floor(m / 60);
    const mm = m % 60;
    const hr12 = ((h + 11) % 12) + 1;
    const ampm = h < 12 ? "AM" : "PM";
    out.push(`${hr12}:${mm.toString().padStart(2, "0")} ${ampm}`);
  }
  return out;
}

// Get the Monday of the week containing `d`
function startOfWeek(d: Date): Date {
  const out = new Date(d);
  out.setHours(0, 0, 0, 0);
  const day = out.getDay(); // 0=Sun..6=Sat
  const diff = (day + 6) % 7; // days since Monday
  out.setDate(out.getDate() - diff);
  return out;
}

function addDays(d: Date, n: number): Date {
  const out = new Date(d);
  out.setDate(out.getDate() + n);
  return out;
}

function fmtDay(d: Date) {
  return d.getDate();
}
function fmtMonth(d: Date) {
  return d.toLocaleString("en-US", { month: "short" });
}

// Deterministic pseudo-random booking pattern using doctor + date + slot
function isBooked(doctorId: string, date: Date, slot: string): boolean {
  const key = `${doctorId}-${date.toISOString().slice(0, 10)}-${slot}`;
  let h = 5381;
  for (let i = 0; i < key.length; i++) h = ((h << 5) + h + key.charCodeAt(i)) | 0;
  return Math.abs(h) % 100 < 38; // ~38% booked
}

function isPast(date: Date, slot: string): boolean {
  const now = new Date();
  if (date.toDateString() !== now.toDateString()) return date < now;
  // parse slot like "9:30 AM"
  const m = slot.match(/(\d+):(\d+)\s*(AM|PM)/i);
  if (!m) return false;
  let hh = Number(m[1]);
  const mm = Number(m[2]);
  const ap = m[3]!.toUpperCase();
  if (ap === "PM" && hh !== 12) hh += 12;
  if (ap === "AM" && hh === 12) hh = 0;
  const slotDate = new Date(date);
  slotDate.setHours(hh, mm, 0, 0);
  return slotDate < now;
}

export function AvailabilityTab({ doctor }: { doctor: Doctor }) {
  const today = useMemo(() => new Date(), []);
  const thisWeekStart = useMemo(() => startOfWeek(today), [today]);
  const [weekStart, setWeekStart] = useState<Date>(thisWeekStart);
  const [selected, setSelected] = useState<SelectedSlot | null>(null);

  const days = useMemo(
    () =>
      DAYS.slice(0, 6).map((label, i) => ({
        label,
        date: addDays(weekStart, i),
      })),
    [weekStart]
  );

  const isThisWeek = weekStart.getTime() === thisWeekStart.getTime();
  const weekEnd = addDays(weekStart, 5);
  const weekRange =
    weekStart.getMonth() === weekEnd.getMonth()
      ? `${fmtMonth(weekStart)} ${fmtDay(weekStart)} – ${fmtDay(weekEnd)}`
      : `${fmtMonth(weekStart)} ${fmtDay(weekStart)} – ${fmtMonth(weekEnd)} ${fmtDay(weekEnd)}`;

  return (
    <>
      <div id="availability" className="space-y-4">
        {/* Hours strip */}
        <div className="flex items-center gap-2 text-sm text-white/60">
          <Clock className="w-4 h-4 text-accent" />
          <span>
            <span className="text-white/85">Mon–Fri 8AM–5PM</span> ·{" "}
            <span className="text-white/85">Sat 8AM–1PM</span> ·{" "}
            <span className="text-white/50">Sun Closed</span>
          </span>
        </div>

        <div className="bg-card border border-white/[0.06] rounded-[12px] p-5 md:p-6">
          {/* Week navigator */}
          <div className="flex items-center justify-between gap-3 mb-5">
            <button
              onClick={() => setWeekStart((w) => addDays(w, -7))}
              disabled={weekStart <= thisWeekStart}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-input border border-white/[0.06] text-sm text-white/80 hover:border-accent/40 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <ChevronLeft className="w-4 h-4" />
              <span className="hidden sm:inline">Previous week</span>
            </button>
            <div className="text-center">
              <p className="font-display font-semibold text-sm md:text-base">
                {isThisWeek ? "This week" : weekRange}
              </p>
              {!isThisWeek && (
                <p className="text-[11px] text-white/40">{weekRange}</p>
              )}
            </div>
            <button
              onClick={() => setWeekStart((w) => addDays(w, 7))}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-input border border-white/[0.06] text-sm text-white/80 hover:border-accent/40"
            >
              <span className="hidden sm:inline">Next week</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* Day grid — horizontal scroll on mobile, 6-col grid on desktop */}
          <div className="flex gap-3 overflow-x-auto snap-x snap-mandatory -mx-5 px-5 lg:mx-0 lg:px-0 lg:grid lg:grid-cols-6 lg:overflow-visible pb-2 lg:pb-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {days.map(({ label, date }) => {
              const slots = SLOTS_PER_DAY[label as DayKey];
              const isToday = date.toDateString() === today.toDateString();
              return (
                <div key={label} className="snap-start shrink-0 w-[140px] lg:w-auto space-y-2.5">
                  <div
                    className={`text-center pb-2 border-b ${
                      isToday ? "border-accent/50" : "border-white/[0.06]"
                    }`}
                  >
                    <p
                      className={`text-[11px] uppercase tracking-wider ${
                        isToday ? "text-accent" : "text-white/50"
                      }`}
                    >
                      {label}
                    </p>
                    <p
                      className={`mt-0.5 font-display font-bold text-lg ${
                        isToday ? "text-accent" : "text-white"
                      }`}
                    >
                      {fmtDay(date)}
                    </p>
                  </div>
                  <div className="space-y-1.5">
                    {slots.length === 0 ? (
                      <p className="text-center text-[11px] text-white/30 py-3">
                        Closed
                      </p>
                    ) : (
                      slots.map((s) => {
                        const booked = isBooked(doctor.id, date, s);
                        const past = isPast(date, s);
                        const disabled = booked || past;
                        const isSelected =
                          selected &&
                          selected.date.toDateString() === date.toDateString() &&
                          selected.slot === s;
                        return (
                          <button
                            key={s}
                            type="button"
                            disabled={disabled}
                            onClick={() =>
                              setSelected({
                                doctor,
                                date,
                                slot: s,
                                dayLabel: label,
                              })
                            }
                            className={[
                              "w-full h-9 px-2 rounded-lg text-[12px] font-medium transition border",
                              isSelected
                                ? "bg-accent text-black border-accent shadow-[0_0_0_3px_rgba(45,212,191,0.18)]"
                                : disabled
                                ? booked
                                  ? "bg-input/40 text-white/25 border-transparent line-through cursor-not-allowed"
                                  : "bg-input/30 text-white/20 border-transparent cursor-not-allowed"
                                : "bg-input text-accent border-transparent hover:border-accent/50",
                            ].join(" ")}
                          >
                            {s.replace(/\s(AM|PM)/, "")}
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Legend */}
          <div className="mt-5 pt-4 border-t border-white/[0.06] flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-white/50">
            <Legend swatch="bg-input border border-white/10" label="Available" />
            <Legend swatch="bg-accent" label="Selected" />
            <Legend swatch="bg-input/40 line-through" label="Booked" />
            <span className="ml-auto inline-flex items-center gap-1.5">
              <Info className="w-3.5 h-3.5" />
              Times shown in CAT (Africa/Harare)
            </span>
          </div>
        </div>
      </div>

      <BookingDrawer
        slot={selected}
        onClose={() => setSelected(null)}
      />
    </>
  );
}

function Legend({ swatch, label }: { swatch: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-2">
      <span className={`inline-block w-4 h-4 rounded ${swatch}`} />
      {label}
    </span>
  );
}
