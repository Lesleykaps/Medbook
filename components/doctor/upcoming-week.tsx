"use client";

import { useMemo } from "react";

const DAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

// Deterministic counts for the upcoming 7 days
const COUNTS = [8, 6, 9, 7, 10, 4, 0];

export function UpcomingWeek() {
  const today = useMemo(() => new Date(), []);
  const todayIdx = (today.getDay() + 6) % 7; // 0=Mon..6=Sun
  const max = Math.max(...COUNTS, 1);

  // Build dates aligned to current weekday so leading day == today
  const days = useMemo(() => {
    const out: { label: string; date: number; count: number; isToday: boolean }[] = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(today);
      d.setDate(today.getDate() + i);
      const wd = (d.getDay() + 6) % 7;
      out.push({
        label: DAY_LABELS[wd]!,
        date: d.getDate(),
        count: COUNTS[i]!,
        isToday: i === 0,
      });
    }
    return out;
  }, [today]);

  const total = COUNTS.reduce((a, b) => a + b, 0);

  return (
    <section className="bg-[#111113] border border-white/[0.06] rounded-[14px] p-5 md:p-6">
      <header className="flex items-center justify-between mb-5">
        <div>
          <h2 className="font-display font-semibold text-base">Upcoming week</h2>
          <p className="text-xs text-white/50 mt-0.5">
            {total} appointments scheduled
          </p>
        </div>
        <span className="text-[11px] text-white/40">Next 7 days</span>
      </header>

      <div className="grid grid-cols-7 gap-2 md:gap-3">
        {days.map((d, i) => {
          const pct = (d.count / max) * 100;
          const closed = d.count === 0;
          return (
            <div
              key={i}
              className={`relative rounded-[10px] border p-3 flex flex-col items-center transition cursor-pointer ${
                d.isToday
                  ? "bg-accent/[0.07] border-accent/40"
                  : closed
                  ? "bg-input/40 border-white/[0.04]"
                  : "bg-input border-white/[0.06] hover:border-white/15"
              }`}
            >
              <p
                className={`text-[10px] uppercase tracking-wider ${
                  d.isToday ? "text-accent" : "text-white/40"
                }`}
              >
                {d.label}
              </p>
              <p
                className={`mt-0.5 font-display font-bold text-lg ${
                  d.isToday ? "text-accent" : "text-white"
                }`}
              >
                {d.date}
              </p>

              {/* bar */}
              <div className="mt-3 w-full h-1.5 rounded-full bg-card overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    d.isToday ? "bg-accent" : closed ? "bg-white/10" : "bg-accent/60"
                  }`}
                  style={{ width: `${closed ? 0 : pct}%` }}
                />
              </div>

              <p
                className={`mt-2 text-xs font-semibold ${
                  closed ? "text-white/30" : d.isToday ? "text-accent" : "text-white/80"
                }`}
              >
                {closed ? "Closed" : `${d.count} appts`}
              </p>
            </div>
          );
        })}
      </div>
    </section>
  );
}
