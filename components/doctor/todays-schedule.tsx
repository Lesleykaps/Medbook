"use client";

import { useEffect, useState } from "react";
import { Stethoscope, Video, MoreHorizontal } from "lucide-react";
import type { Appointment } from "@/lib/data";

const TYPE_ICON = { "In-person": Stethoscope, Online: Video } as const;

const STATUS_STYLES: Record<
  Appointment["status"],
  { label: string; class: string; dot: string }
> = {
  confirmed: {
    label: "Confirmed",
    class: "bg-emerald-500/10 text-emerald-300 border-emerald-500/30",
    dot: "bg-emerald-400",
  },
  pending: {
    label: "Pending",
    class: "bg-amber-500/10 text-amber-300 border-amber-500/30",
    dot: "bg-amber-400",
  },
  cancelled: {
    label: "Cancelled",
    class: "bg-red-500/10 text-red-300 border-red-500/30",
    dot: "bg-red-400",
  },
  completed: {
    label: "Completed",
    class: "bg-white/5 text-white/60 border-white/10",
    dot: "bg-white/40",
  },
};

const REASONS = [
  "Follow-up consultation",
  "Routine check-up",
  "Lab results review",
  "Prescription refill",
  "New patient visit",
  "Chronic care review",
];

const AVATAR_GRADIENTS = [
  "from-fuchsia-400/50 to-violet-500/30",
  "from-amber-400/50 to-orange-500/30",
  "from-sky-400/50 to-indigo-500/30",
  "from-emerald-400/50 to-teal-500/30",
  "from-rose-400/50 to-pink-500/30",
  "from-lime-400/50 to-green-500/30",
];

function initials(name: string) {
  return name
    .split(/\s+/)
    .map((p) => p[0]!)
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

function slotToMinutes(slot: string): number {
  const m = slot.match(/(\d+):(\d+)\s*(AM|PM)/i);
  if (!m) return 0;
  let hh = Number(m[1]);
  const mm = Number(m[2]);
  const ap = m[3]!.toUpperCase();
  if (ap === "PM" && hh !== 12) hh += 12;
  if (ap === "AM" && hh === 12) hh = 0;
  return hh * 60 + mm;
}

export function TodaysSchedule({ appointments }: { appointments: Appointment[] }) {
  const [nowMinutes, setNowMinutes] = useState<number | null>(null);

  useEffect(() => {
    const tick = () => {
      const d = new Date();
      setNowMinutes(d.getHours() * 60 + d.getMinutes());
    };
    tick();
    const id = setInterval(tick, 60_000);
    return () => clearInterval(id);
  }, []);

  // Order by time
  const sorted = [...appointments].sort(
    (a, b) => slotToMinutes(a.time) - slotToMinutes(b.time)
  );

  // Determine where the "now" line sits — index of first appointment after now
  const now = nowMinutes ?? -1;
  const nextIdx = sorted.findIndex((a) => slotToMinutes(a.time) > now);
  const showLineAt = nowMinutes === null ? -1 : nextIdx === -1 ? sorted.length : nextIdx;
  const todayLabel = new Date().toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
  });

  const nowLabel =
    nowMinutes === null
      ? ""
      : (() => {
          const h = Math.floor(now / 60);
          const m = now % 60;
          const hr12 = ((h + 11) % 12) + 1;
          const ampm = h < 12 ? "AM" : "PM";
          return `${hr12}:${m.toString().padStart(2, "0")} ${ampm}`;
        })();

  return (
    <section className="bg-[#111113] border border-white/[0.06] rounded-[14px] p-5 md:p-6">
      <header className="flex items-center justify-between mb-5">
        <div>
          <h2 className="font-display font-semibold text-base">
            Today&apos;s Schedule
          </h2>
          <p className="text-xs text-white/50 mt-0.5">{todayLabel}</p>
        </div>
        <span className="inline-flex items-center gap-1.5 text-xs text-white/60">
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full rounded-full bg-accent opacity-75 animate-ping" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-accent" />
          </span>
          Live
        </span>
      </header>

      {sorted.length === 0 ? (
        <p className="text-sm text-white/50 py-10 text-center">
          No appointments scheduled for today.
        </p>
      ) : (
        <ol className="relative">
          {/* timeline rail */}
          <span className="absolute left-[68px] top-2 bottom-2 w-px bg-white/[0.06]" />

          {sorted.map((appt, i) => (
            <li key={appt.id}>
              {showLineAt === i && <NowLine label={nowLabel} />}
              <Row appt={appt} index={i} />
            </li>
          ))}
          {showLineAt === sorted.length && <NowLine label={nowLabel} />}
        </ol>
      )}
    </section>
  );
}

function Row({ appt, index }: { appt: Appointment; index: number }) {
  const Icon = TYPE_ICON[appt.type];
  const status = STATUS_STYLES[appt.status];
  const reason = REASONS[index % REASONS.length];
  const gradient = AVATAR_GRADIENTS[index % AVATAR_GRADIENTS.length];

  return (
    <div className="grid grid-cols-[60px_1fr_auto] items-center gap-4 py-3 group">
      {/* Time */}
      <div className="text-right">
        <p className="text-sm font-semibold text-white">{appt.time.replace(/:00\s/, " ")}</p>
        <p className="text-[10px] text-white/40 uppercase tracking-wider">30 min</p>
      </div>

      {/* Dot + content */}
      <div className="relative pl-6">
        <span className="absolute left-0 top-2.5 grid place-items-center w-3 h-3">
          <span
            className={`absolute inset-0 rounded-full ${status.dot} opacity-30 blur-sm`}
          />
          <span
            className={`relative w-2.5 h-2.5 rounded-full ring-2 ring-[#111113] ${status.dot}`}
          />
        </span>
        <div className="flex items-center gap-3">
          <div
            className={`w-9 h-9 rounded-full bg-gradient-to-br ${gradient} grid place-items-center font-display font-semibold text-xs text-white shadow-[inset_0_0_0_1px_rgba(255,255,255,0.12)] shrink-0`}
          >
            {initials(appt.patientName)}
          </div>
          <div className="min-w-0">
            <p className="text-sm font-medium text-white truncate">
              {appt.patientName}
            </p>
            <p className="text-xs text-white/50 truncate">{reason}</p>
          </div>
        </div>
      </div>

      {/* Right cluster */}
      <div className="flex items-center gap-2 shrink-0">
        <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-input border border-white/[0.06] text-white/70">
          <Icon className="w-3 h-3" />
          {appt.type}
        </span>
        <span
          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border ${status.class}`}
        >
          {status.label}
        </span>
        <button
          aria-label="More"
          className="hidden sm:grid place-items-center w-8 h-8 rounded-lg text-white/40 hover:text-white hover:bg-input transition opacity-0 group-hover:opacity-100"
        >
          <MoreHorizontal className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

function NowLine({ label }: { label: string }) {
  return (
    <div className="grid grid-cols-[60px_1fr_auto] items-center gap-4 py-1">
      <p className="text-right text-[11px] font-semibold text-accent">{label}</p>
      <div className="pl-6 relative">
        <span className="absolute left-0 top-1/2 -translate-y-1/2 grid place-items-center w-3 h-3">
          <span className="absolute inset-0 rounded-full bg-accent opacity-50 blur-sm animate-pulse" />
          <span className="relative w-2.5 h-2.5 rounded-full bg-accent ring-2 ring-[#111113]" />
        </span>
        <span className="block h-px bg-gradient-to-r from-accent via-accent/40 to-transparent" />
      </div>
      <span className="text-[10px] uppercase tracking-wider text-accent/80 font-semibold">
        Now
      </span>
    </div>
  );
}
