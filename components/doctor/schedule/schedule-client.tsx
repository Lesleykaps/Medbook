"use client";

import { useMemo, useState } from "react";
import { Save, Plus, X, CalendarOff, Info } from "lucide-react";
import { useToast } from "../toast";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
type DayKey = (typeof DAYS)[number];

// Slots: 8:00 AM .. 6:00 PM in 30-min intervals (20 rows)
const SLOTS: string[] = (() => {
  const out: string[] = [];
  for (let m = 8 * 60; m < 18 * 60; m += 30) {
    const h = Math.floor(m / 60);
    const mm = m % 60;
    const hr12 = ((h + 11) % 12) + 1;
    const ampm = h < 12 ? "AM" : "PM";
    out.push(`${hr12}:${mm.toString().padStart(2, "0")} ${ampm}`);
  }
  return out;
})();

type CellState = "available" | "blocked" | "booked";

const TIMES_OPTIONS: string[] = (() => {
  const out: string[] = [];
  for (let m = 7 * 60; m <= 20 * 60; m += 30) {
    const h = Math.floor(m / 60);
    const mm = m % 60;
    const hr12 = ((h + 11) % 12) + 1;
    const ampm = h < 12 ? "AM" : "PM";
    out.push(`${hr12}:${mm.toString().padStart(2, "0")} ${ampm}`);
  }
  return out;
})();

function key(day: DayKey, slotIdx: number) {
  return `${day}-${slotIdx}`;
}

// Initial defaults: weekday available + Sat 8AM-1PM available + a few prebooked
function buildInitialGrid(): Record<string, CellState> {
  const out: Record<string, CellState> = {};
  DAYS.forEach((day) => {
    SLOTS.forEach((slot, i) => {
      let state: CellState = "available";
      if (day === "Sun") state = "blocked";
      else if (day === "Sat" && i >= 10) state = "blocked"; // 1pm onwards
      out[key(day, i)] = state;
    });
  });
  // Pre-booked deterministic
  const booked: [DayKey, number][] = [
    ["Mon", 2],
    ["Mon", 6],
    ["Tue", 4],
    ["Wed", 1],
    ["Wed", 9],
    ["Thu", 3],
    ["Fri", 7],
    ["Fri", 12],
    ["Sat", 4],
  ];
  booked.forEach(([d, i]) => {
    if (out[key(d, i)] === "available") out[key(d, i)] = "booked";
  });
  return out;
}

type RecurringHours = Record<DayKey, { enabled: boolean; start: string; end: string }>;

const DEFAULT_HOURS: RecurringHours = {
  Mon: { enabled: true, start: "8:00 AM", end: "5:00 PM" },
  Tue: { enabled: true, start: "8:00 AM", end: "5:00 PM" },
  Wed: { enabled: true, start: "8:00 AM", end: "5:00 PM" },
  Thu: { enabled: true, start: "8:00 AM", end: "5:00 PM" },
  Fri: { enabled: true, start: "8:00 AM", end: "5:00 PM" },
  Sat: { enabled: true, start: "8:00 AM", end: "1:00 PM" },
  Sun: { enabled: false, start: "9:00 AM", end: "1:00 PM" },
};

export function ScheduleClient() {
  const [grid, setGrid] = useState<Record<string, CellState>>(buildInitialGrid);
  const [hours, setHours] = useState<RecurringHours>(DEFAULT_HOURS);
  const [blockedDates, setBlockedDates] = useState<{ date: string; reason: string }[]>(
    [
      { date: "2026-04-30", reason: "Independence Day" },
      { date: "2026-05-25", reason: "Africa Day" },
    ]
  );
  const [newDate, setNewDate] = useState("");
  const [newReason, setNewReason] = useState("");
  const { show } = useToast();

  const stats = useMemo(() => {
    let avail = 0, blocked = 0, booked = 0;
    Object.values(grid).forEach((s) => {
      if (s === "available") avail++;
      else if (s === "blocked") blocked++;
      else booked++;
    });
    return { avail, blocked, booked };
  }, [grid]);

  const toggleCell = (k: string) => {
    setGrid((g) => {
      const cur = g[k];
      if (cur === "booked") return g; // not clickable
      return { ...g, [k]: cur === "available" ? "blocked" : "available" };
    });
  };

  const updateHours = <K extends keyof RecurringHours[DayKey]>(
    day: DayKey,
    field: K,
    value: RecurringHours[DayKey][K]
  ) => {
    setHours((h) => ({ ...h, [day]: { ...h[day], [field]: value } }));
  };

  const addBlockedDate = () => {
    if (!newDate) return;
    if (blockedDates.some((b) => b.date === newDate)) {
      show("That date is already blocked", "info");
      return;
    }
    setBlockedDates((d) =>
      [...d, { date: newDate, reason: newReason || "Unavailable" }].sort(
        (a, b) => a.date.localeCompare(b.date)
      )
    );
    setNewDate("");
    setNewReason("");
  };

  const removeBlockedDate = (date: string) => {
    setBlockedDates((d) => d.filter((b) => b.date !== date));
  };

  const onSave = () => {
    show("Schedule updated");
  };

  return (
    <div className="space-y-6 max-w-[1400px] mx-auto pb-24">
      <div className="flex items-end justify-between gap-4 flex-wrap">
        <div>
          <h1 className="font-display text-2xl md:text-3xl font-bold tracking-tight">
            Schedule
          </h1>
          <p className="text-sm text-white/60 mt-1">
            Set your weekly availability, recurring hours and blocked dates.
          </p>
        </div>
        <button
          onClick={onSave}
          className="h-11 px-5 rounded-xl bg-accent text-black font-semibold text-sm inline-flex items-center gap-2 hover:bg-accent-hover transition shadow-[0_0_0_1px_rgba(45,212,191,0.4),0_8px_24px_-8px_rgba(45,212,191,0.6)] active:scale-[0.98]"
        >
          <Save className="w-4 h-4" />
          Save changes
        </button>
      </div>

      {/* Weekly grid */}
      <section className="bg-[#111113] border border-white/[0.06] rounded-[14px] p-5 md:p-6">
        <header className="flex items-center justify-between mb-4 flex-wrap gap-2">
          <div>
            <h2 className="font-display font-semibold text-base">Weekly availability</h2>
            <p className="text-xs text-white/50 mt-0.5">
              Click any cell to toggle between available and blocked. Booked
              cells cannot be edited.
            </p>
          </div>
          <div className="flex items-center gap-3 text-[11px] text-white/50">
            <Stat color="bg-emerald-500/30 border-emerald-400/40" label={`${stats.avail} available`} />
            <Stat color="bg-accent/40 border-accent/50" label={`${stats.booked} booked`} />
            <Stat color="bg-white/5 border-white/15" label={`${stats.blocked} blocked`} />
          </div>
        </header>

        <div className="overflow-x-auto -mx-2 px-2">
          <div className="min-w-[760px]">
            {/* Header row */}
            <div className="grid grid-cols-[80px_repeat(7,1fr)] gap-1.5 mb-1.5">
              <div></div>
              {DAYS.map((d) => (
                <div
                  key={d}
                  className="text-center text-[11px] uppercase tracking-wider font-semibold text-white/50 py-2"
                >
                  {d}
                </div>
              ))}
            </div>

            {/* Slot rows */}
            <div className="space-y-1.5">
              {SLOTS.map((slot, i) => (
                <div
                  key={slot}
                  className="grid grid-cols-[80px_repeat(7,1fr)] gap-1.5 items-center"
                >
                  <div className="text-[11px] text-white/45 tabular-nums text-right pr-2">
                    {slot}
                  </div>
                  {DAYS.map((d) => {
                    const k = key(d, i);
                    const state = grid[k]!;
                    return (
                      <button
                        key={k}
                        type="button"
                        onClick={() => toggleCell(k)}
                        disabled={state === "booked"}
                        title={
                          state === "booked"
                            ? "Booked appointment"
                            : state === "available"
                            ? "Click to block"
                            : "Click to make available"
                        }
                        className={[
                          "h-7 rounded-md border text-[10px] font-medium transition",
                          state === "available"
                            ? "bg-emerald-500/10 border-emerald-500/30 hover:bg-emerald-500/20 text-emerald-300/80"
                            : state === "booked"
                            ? "bg-accent/15 border-accent/40 text-accent cursor-not-allowed"
                            : "bg-white/[0.03] border-white/[0.06] hover:bg-white/[0.06] text-white/40",
                        ].join(" ")}
                      >
                        {state === "booked" ? "•" : ""}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-4 pt-4 border-t border-white/[0.06] flex items-center gap-2 text-[11px] text-white/50">
          <Info className="w-3.5 h-3.5" />
          Times shown in CAT (Africa/Harare). Changes take effect after saving.
        </div>
      </section>

      {/* Recurring hours */}
      <section className="bg-[#111113] border border-white/[0.06] rounded-[14px] p-5 md:p-6">
        <header className="mb-4">
          <h2 className="font-display font-semibold text-base">Recurring hours</h2>
          <p className="text-xs text-white/50 mt-0.5">
            Default operating hours for each day of the week.
          </p>
        </header>

        <ul className="divide-y divide-white/[0.04]">
          {DAYS.map((day) => {
            const h = hours[day];
            return (
              <li
                key={day}
                className="grid grid-cols-1 sm:grid-cols-[140px_1fr_auto] gap-3 items-center py-3"
              >
                <label className="flex items-center gap-3 cursor-pointer">
                  <span
                    className={`grid place-items-center w-4 h-4 rounded-[5px] border transition ${
                      h.enabled
                        ? "bg-accent border-accent"
                        : "bg-input border-white/15"
                    }`}
                  >
                    {h.enabled && (
                      <svg
                        className="w-3 h-3 text-black"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="3"
                        viewBox="0 0 24 24"
                      >
                        <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                      </svg>
                    )}
                  </span>
                  <input
                    type="checkbox"
                    checked={h.enabled}
                    onChange={(e) => updateHours(day, "enabled", e.target.checked)}
                    className="sr-only"
                  />
                  <span className="text-sm font-medium text-white">{day}</span>
                </label>
                <div className="flex items-center gap-2">
                  <TimeSelect
                    value={h.start}
                    onChange={(v) => updateHours(day, "start", v)}
                    disabled={!h.enabled}
                  />
                  <span className="text-white/30 text-sm">–</span>
                  <TimeSelect
                    value={h.end}
                    onChange={(v) => updateHours(day, "end", v)}
                    disabled={!h.enabled}
                  />
                </div>
                <span className="text-xs text-white/40 sm:text-right">
                  {h.enabled ? `${hoursBetween(h.start, h.end)} hrs` : "Closed"}
                </span>
              </li>
            );
          })}
        </ul>
      </section>

      {/* Blocked specific dates */}
      <section className="bg-[#111113] border border-white/[0.06] rounded-[14px] p-5 md:p-6">
        <header className="mb-4">
          <h2 className="font-display font-semibold text-base">Block specific dates</h2>
          <p className="text-xs text-white/50 mt-0.5">
            Mark public holidays, leave or any day you&apos;ll be unavailable.
          </p>
        </header>

        {/* Add row */}
        <div className="grid grid-cols-1 md:grid-cols-[200px_1fr_auto] gap-3 mb-5">
          <input
            type="date"
            value={newDate}
            onChange={(e) => setNewDate(e.target.value)}
            className="h-10 px-3 rounded-lg bg-input border border-white/[0.06] text-sm focus:outline-none focus:border-accent/40 [color-scheme:dark]"
          />
          <input
            value={newReason}
            onChange={(e) => setNewReason(e.target.value)}
            placeholder="Reason (e.g. Independence Day)"
            className="h-10 px-3 rounded-lg bg-input border border-white/[0.06] text-sm placeholder:text-white/40 focus:outline-none focus:border-accent/40"
          />
          <button
            onClick={addBlockedDate}
            disabled={!newDate}
            className="h-10 px-4 rounded-lg bg-accent text-black font-semibold text-sm inline-flex items-center gap-1.5 hover:bg-accent-hover transition disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Plus className="w-4 h-4" />
            Add date
          </button>
        </div>

        {blockedDates.length === 0 ? (
          <p className="text-sm text-white/50 py-6 text-center">
            No blocked dates. Add one above.
          </p>
        ) : (
          <ul className="space-y-2">
            {blockedDates.map((b) => (
              <li
                key={b.date}
                className="flex items-center gap-3 bg-input border border-white/[0.06] rounded-lg px-4 py-3"
              >
                <span className="grid place-items-center w-9 h-9 rounded-lg bg-red-500/10 border border-red-500/30 text-red-400 shrink-0">
                  <CalendarOff className="w-4 h-4" />
                </span>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-white">
                    {new Date(`${b.date}T00:00:00`).toLocaleDateString("en-US", {
                      weekday: "long",
                      month: "long",
                      day: "numeric",
                      year: "numeric",
                    })}
                  </p>
                  <p className="text-xs text-white/50 mt-0.5">{b.reason}</p>
                </div>
                <button
                  onClick={() => removeBlockedDate(b.date)}
                  aria-label="Remove"
                  className="grid place-items-center w-8 h-8 rounded-lg text-white/40 hover:text-red-400 hover:bg-red-500/10 transition"
                >
                  <X className="w-4 h-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function Stat({ color, label }: { color: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={`inline-block w-3 h-3 rounded ${color}`} />
      {label}
    </span>
  );
}

function TimeSelect({
  value,
  onChange,
  disabled,
}: {
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
}) {
  return (
    <select
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
      className="h-10 px-3 rounded-lg bg-input border border-white/[0.06] text-sm cursor-pointer focus:outline-none focus:border-accent/40 disabled:opacity-40 disabled:cursor-not-allowed appearance-none"
    >
      {TIMES_OPTIONS.map((t) => (
        <option key={t} value={t} className="bg-card">
          {t}
        </option>
      ))}
    </select>
  );
}

function parseTime(t: string): number {
  const m = t.match(/(\d+):(\d+)\s*(AM|PM)/i);
  if (!m) return 0;
  let hh = Number(m[1]);
  const mm = Number(m[2]);
  if (m[3]!.toUpperCase() === "PM" && hh !== 12) hh += 12;
  if (m[3]!.toUpperCase() === "AM" && hh === 12) hh = 0;
  return hh * 60 + mm;
}
function hoursBetween(a: string, b: string): string {
  const diff = (parseTime(b) - parseTime(a)) / 60;
  return diff.toFixed(diff % 1 === 0 ? 0 : 1);
}
