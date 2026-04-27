"use client";

import { useMemo, useState } from "react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  type TooltipProps,
} from "recharts";
import {
  Calendar,
  Star,
  TrendingUp,
  MapPin,
  Crown,
  Trophy,
  Medal,
  Users,
  Stethoscope,
} from "lucide-react";
import { buildAdminDoctors } from "../doctors/mock";

type Range = "7d" | "30d" | "90d" | "ytd" | "custom";

const RANGES: { id: Range; label: string }[] = [
  { id: "7d", label: "Last 7 days" },
  { id: "30d", label: "Last 30 days" },
  { id: "90d", label: "Last 90 days" },
  { id: "ytd", label: "This year" },
  { id: "custom", label: "Custom" },
];

const SCALE: Record<Range, number> = {
  "7d": 0.18,
  "30d": 0.6,
  "90d": 1,
  ytd: 1.4,
  custom: 1,
};

// ---- 12 months of patient growth (cumulative new) ----
const PATIENT_GROWTH = [
  { month: "May", value: 280 },
  { month: "Jun", value: 320 },
  { month: "Jul", value: 410 },
  { month: "Aug", value: 460 },
  { month: "Sep", value: 540 },
  { month: "Oct", value: 590 },
  { month: "Nov", value: 670 },
  { month: "Dec", value: 720 },
  { month: "Jan", value: 810 },
  { month: "Feb", value: 880 },
  { month: "Mar", value: 970 },
  { month: "Apr", value: 1080 },
];

const REVENUE = [
  { month: "May", value: 9_200 },
  { month: "Jun", value: 10_400 },
  { month: "Jul", value: 11_800 },
  { month: "Aug", value: 12_300 },
  { month: "Sep", value: 13_600 },
  { month: "Oct", value: 12_900 },
  { month: "Nov", value: 14_200 },
  { month: "Dec", value: 15_800 },
  { month: "Jan", value: 13_400 },
  { month: "Feb", value: 14_900 },
  { month: "Mar", value: 16_700 },
  { month: "Apr", value: 12_450 },
];

const HOURS = ["8AM", "9AM", "10AM", "11AM", "12PM", "1PM", "2PM", "3PM", "4PM", "5PM"];
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

// Density 0..1 — peaks 9-11AM and 2-4PM, weekends quieter
function densityFor(dayIdx: number, hourIdx: number): number {
  const h = hourIdx; // 0..9 -> 8AM..5PM
  const morningPeak = Math.exp(-Math.pow(h - 2, 2) / 2.2);
  const afternoonPeak = 0.85 * Math.exp(-Math.pow(h - 7, 2) / 2.5);
  const noonDip = h === 4 ? 0.3 : 1; // lunch
  const dayFactor =
    dayIdx === 6 ? 0.05 : dayIdx === 5 ? 0.55 : 1; // Sun closed, Sat half
  // tiny noise from indices
  const noise = (((dayIdx * 7 + hourIdx * 13) % 11) - 5) / 80;
  return Math.max(
    0,
    Math.min(1, (morningPeak + afternoonPeak) * noonDip * dayFactor + noise)
  );
}

const CITIES = [
  { city: "Harare", patients: 8420, doctors: 142, share: 54.7 },
  { city: "Bulawayo", patients: 3180, doctors: 48, share: 20.6 },
  { city: "Mutare", patients: 1240, doctors: 22, share: 8.0 },
  { city: "Gweru", patients: 980, doctors: 14, share: 6.4 },
  { city: "Masvingo", patients: 740, doctors: 9, share: 4.8 },
  { city: "Kwekwe", patients: 410, doctors: 6, share: 2.7 },
  { city: "Chinhoyi", patients: 290, doctors: 4, share: 1.9 },
  { city: "Victoria Falls", patients: 160, doctors: 2, share: 1.0 },
];

export function AnalyticsClient() {
  const [range, setRange] = useState<Range>("30d");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  const factor = SCALE[range];

  // Top doctors (top 10 by rating then patients)
  const topDoctors = useMemo(() => {
    const all = buildAdminDoctors().filter((d) => d.status === "active");
    return [...all]
      .sort((a, b) => b.rating - a.rating || b.patients - a.patients)
      .slice(0, 10)
      .map((d, i) => ({
        ...d,
        rank: i + 1,
        bookings: Math.max(8, Math.round(d.patients * (0.55 + (i % 4) * 0.08))),
      }));
  }, []);

  // Scaled series
  const patientSeries = useMemo(
    () => PATIENT_GROWTH.map((m) => ({ ...m, value: Math.round(m.value * factor) })),
    [factor]
  );
  const revenueSeries = useMemo(
    () => REVENUE.map((m) => ({ ...m, value: Math.round(m.value * factor) })),
    [factor]
  );

  return (
    <div className="space-y-6 max-w-[1500px] mx-auto">
      {/* Header */}
      <div className="flex items-end justify-between gap-4 flex-wrap">
        <div>
          <h1 className="font-display text-2xl md:text-3xl font-bold tracking-tight">
            Analytics
          </h1>
          <p className="text-sm text-white/60 mt-1">
            Patient growth, revenue, top performers and platform geography.
          </p>
        </div>
        {/* Range selector */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="bg-input border border-white/[0.06] rounded-lg p-1 flex items-center gap-1 overflow-x-auto">
            {RANGES.map((r) => (
              <button
                key={r.id}
                onClick={() => setRange(r.id)}
                className={`h-8 px-3 rounded-md text-xs font-medium whitespace-nowrap transition ${
                  range === r.id
                    ? "bg-accent text-black"
                    : "text-white/60 hover:text-white"
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>
          {range === "custom" && (
            <div className="flex items-center gap-2">
              <DateInput value={from} onChange={setFrom} />
              <span className="text-white/30 text-sm">–</span>
              <DateInput value={to} onChange={setTo} />
            </div>
          )}
        </div>
      </div>

      {/* Top: area + bar */}
      <div className="grid lg:grid-cols-2 gap-6">
        <ChartCard
          title="Patient growth"
          subtitle="New patients per month"
          legend={
            <span className="inline-flex items-center gap-2 text-xs text-white/60">
              <span className="w-2.5 h-2.5 rounded-full bg-accent" />
              Patients
            </span>
          }
        >
          <div className="h-[300px]">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={patientSeries} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="patientArea" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#2DD4BF" stopOpacity={0.55} />
                    <stop offset="100%" stopColor="#2DD4BF" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="rgba(255,255,255,0.05)" vertical={false} />
                <XAxis
                  dataKey="month"
                  stroke="rgba(255,255,255,0.4)"
                  tick={{ fill: "rgba(255,255,255,0.5)", fontSize: 11 }}
                  axisLine={{ stroke: "rgba(255,255,255,0.06)" }}
                  tickLine={false}
                />
                <YAxis
                  stroke="rgba(255,255,255,0.4)"
                  tick={{ fill: "rgba(255,255,255,0.5)", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip content={<DarkTooltip />} cursor={{ stroke: "rgba(45,212,191,0.35)" }} />
                <Area
                  type="monotone"
                  dataKey="value"
                  name="Patients"
                  stroke="#2DD4BF"
                  strokeWidth={2.5}
                  fill="url(#patientArea)"
                  dot={false}
                  activeDot={{ r: 5, fill: "#2DD4BF", strokeWidth: 3, stroke: "#09090B" }}
                  isAnimationActive
                  animationDuration={1100}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>

        <ChartCard
          title="Monthly revenue"
          subtitle="Last 12 months"
          legend={
            <span className="inline-flex items-center gap-2 text-xs text-white/60">
              <span className="w-2.5 h-2.5 rounded-full bg-sky-400" />
              Revenue
            </span>
          }
        >
          <div className="h-[300px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={revenueSeries} margin={{ top: 10, right: 8, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="revBar" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#38BDF8" stopOpacity={0.95} />
                    <stop offset="100%" stopColor="#0EA5E9" stopOpacity={0.7} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="rgba(255,255,255,0.05)" vertical={false} />
                <XAxis
                  dataKey="month"
                  stroke="rgba(255,255,255,0.4)"
                  tick={{ fill: "rgba(255,255,255,0.5)", fontSize: 11 }}
                  axisLine={{ stroke: "rgba(255,255,255,0.06)" }}
                  tickLine={false}
                />
                <YAxis
                  stroke="rgba(255,255,255,0.4)"
                  tick={{ fill: "rgba(255,255,255,0.5)", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => `$${(v / 1000).toFixed(0)}k`}
                />
                <Tooltip content={<DarkTooltip prefix="$" />} cursor={{ fill: "rgba(255,255,255,0.03)" }} />
                <Bar
                  dataKey="value"
                  name="Revenue"
                  fill="url(#revBar)"
                  radius={[4, 4, 0, 0]}
                  isAnimationActive
                  animationDuration={1000}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>
      </div>

      {/* Top doctors leaderboard */}
      <ChartCard
        title="Top doctors"
        subtitle="Ranked by rating and booking volume"
        legend={
          <span className="inline-flex items-center gap-1.5 text-xs text-white/60">
            <Trophy className="w-3.5 h-3.5 text-amber-400" />
            Top 10 this period
          </span>
        }
      >
        {/* Desktop table */}
        <div className="hidden md:block">
          <div className="grid grid-cols-[60px_1.6fr_1fr_120px_140px_1fr] gap-3 px-1 py-2 text-[11px] uppercase tracking-wider font-semibold text-white/40 border-b border-white/[0.06]">
            <span>Rank</span>
            <span>Doctor</span>
            <span>Speciality</span>
            <span>Rating</span>
            <span>Bookings</span>
            <span>Performance</span>
          </div>
          <ul className="divide-y divide-white/[0.04]">
            {topDoctors.map((d) => (
              <DoctorLeaderRow key={d.id} d={d} max={topDoctors[0]!.bookings} />
            ))}
          </ul>
        </div>
        {/* Mobile list */}
        <ul className="md:hidden divide-y divide-white/[0.04]">
          {topDoctors.map((d) => (
            <DoctorLeaderCard key={d.id} d={d} max={topDoctors[0]!.bookings} />
          ))}
        </ul>
      </ChartCard>

      {/* Heatmap + Geo */}
      <div className="grid lg:grid-cols-[1.4fr_1fr] gap-6">
        <ChartCard
          title="Busiest hours"
          subtitle="Booking density by day & hour"
          legend={<HeatmapLegend />}
        >
          <Heatmap factor={factor} />
        </ChartCard>

        <ChartCard
          title="Geographic distribution"
          subtitle="Patients & doctors by city"
        >
          <GeoList factor={factor} />
        </ChartCard>
      </div>
    </div>
  );
}

// ---- pieces ----

function ChartCard({
  title,
  subtitle,
  legend,
  children,
}: {
  title: string;
  subtitle?: string;
  legend?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="bg-[#111113] border border-white/[0.06] rounded-[14px] p-5 md:p-6">
      <header className="flex items-start justify-between gap-3 mb-4 flex-wrap">
        <div>
          <h2 className="font-display font-semibold text-base">{title}</h2>
          {subtitle && (
            <p className="text-xs text-white/50 mt-0.5">{subtitle}</p>
          )}
        </div>
        {legend}
      </header>
      {children}
    </section>
  );
}

function DateInput({
  value,
  onChange,
}: {
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div className="relative">
      <Calendar className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-white/40 pointer-events-none" />
      <input
        type="date"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-9 pl-8 pr-2 rounded-lg bg-input border border-white/[0.06] text-xs text-white/80 focus:outline-none focus:border-accent/40 [color-scheme:dark]"
      />
    </div>
  );
}

function rankIcon(rank: number) {
  if (rank === 1) return <Crown className="w-4 h-4 text-amber-300" />;
  if (rank === 2) return <Trophy className="w-4 h-4 text-zinc-300" />;
  if (rank === 3) return <Medal className="w-4 h-4 text-orange-400" />;
  return null;
}
function rankClass(rank: number) {
  if (rank === 1) return "bg-amber-300/15 text-amber-300 border-amber-300/30";
  if (rank === 2) return "bg-zinc-300/10 text-zinc-200 border-zinc-300/30";
  if (rank === 3) return "bg-orange-400/15 text-orange-300 border-orange-400/30";
  return "bg-input text-white/60 border-white/[0.06]";
}

function DoctorLeaderRow({
  d,
  max,
}: {
  d: ReturnType<typeof buildAdminDoctors>[number] & { rank: number; bookings: number };
  max: number;
}) {
  const pct = (d.bookings / max) * 100;
  return (
    <li className="grid grid-cols-[60px_1.6fr_1fr_120px_140px_1fr] gap-3 px-1 py-3 items-center hover:bg-white/[0.02] transition rounded-md">
      <span
        className={`inline-flex items-center justify-center gap-1 w-10 h-7 rounded-md border text-xs font-bold ${rankClass(
          d.rank
        )}`}
      >
        {rankIcon(d.rank)}
        {d.rank}
      </span>
      <div className="flex items-center gap-3 min-w-0">
        <span className="grid place-items-center w-9 h-9 rounded-full bg-gradient-to-br from-teal-400/50 to-cyan-500/30 font-display font-semibold text-xs text-white shrink-0">
          {d.avatar}
        </span>
        <div className="min-w-0">
          <p className="text-sm font-medium text-white truncate">{d.name}</p>
          <p className="text-xs text-white/45 truncate">
            {d.location}, {d.city}
          </p>
        </div>
      </div>
      <span className="text-sm text-white/75 truncate">{d.speciality}</span>
      <span className="inline-flex items-center gap-1 text-sm">
        <Star className="w-3.5 h-3.5 text-amber-400 fill-amber-400" />
        <span className="font-semibold tabular-nums text-white">
          {d.rating.toFixed(1)}
        </span>
        <span className="text-white/40 text-xs ml-1">
          ({d.reviews})
        </span>
      </span>
      <span className="text-sm font-semibold text-white tabular-nums">
        {d.bookings.toLocaleString()}
      </span>
      <div className="flex items-center gap-2 min-w-0">
        <div className="flex-1 h-1.5 rounded-full bg-card overflow-hidden">
          <div
            className="h-full rounded-full bg-gradient-to-r from-accent to-sky-400"
            style={{ width: `${pct}%` }}
          />
        </div>
        <span className="text-[10px] text-white/40 tabular-nums shrink-0">
          {pct.toFixed(0)}%
        </span>
      </div>
    </li>
  );
}

function DoctorLeaderCard({
  d,
  max,
}: {
  d: ReturnType<typeof buildAdminDoctors>[number] & { rank: number; bookings: number };
  max: number;
}) {
  const pct = (d.bookings / max) * 100;
  return (
    <li className="flex items-center gap-3 py-3">
      <span
        className={`inline-flex items-center justify-center gap-0.5 w-9 h-9 rounded-md border text-xs font-bold shrink-0 ${rankClass(
          d.rank
        )}`}
      >
        {rankIcon(d.rank) ?? d.rank}
      </span>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold text-white truncate">{d.name}</p>
        <p className="text-xs text-white/55 truncate">{d.speciality}</p>
        <div className="mt-1 flex items-center gap-3 text-xs">
          <span className="inline-flex items-center gap-1">
            <Star className="w-3 h-3 text-amber-400 fill-amber-400" />
            <span className="font-semibold text-white">
              {d.rating.toFixed(1)}
            </span>
          </span>
          <span className="text-white/60">
            {d.bookings.toLocaleString()} bookings
          </span>
        </div>
        <div className="mt-1.5 h-1 rounded-full bg-card overflow-hidden">
          <div
            className="h-full rounded-full bg-gradient-to-r from-accent to-sky-400"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>
    </li>
  );
}

// ---- Heatmap ----

function tealAt(intensity: number) {
  // intensity 0..1 → opacity from 0.04 to 0.95
  const a = 0.04 + intensity * 0.91;
  return `rgba(45, 212, 191, ${a.toFixed(2)})`;
}

function Heatmap({ factor }: { factor: number }) {
  // booking counts per cell scale by range factor
  return (
    <div>
      <p className="md:hidden mb-2 text-[11px] text-white/40 inline-flex items-center gap-1">
        <span>Swipe to see all hours</span>
        <span aria-hidden>→</span>
      </p>
      <div className="overflow-x-auto -mx-2 px-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <div className="min-w-[600px]">
          <div className="grid grid-cols-[44px_repeat(10,1fr)] gap-1.5 mb-1.5">
            <span></span>
            {HOURS.map((h) => (
              <span
                key={h}
                className="text-[10px] uppercase tracking-wider text-white/40 text-center"
              >
                {h}
              </span>
            ))}
          </div>
          <div className="space-y-1.5">
            {DAYS.map((day, dayIdx) => (
              <div
                key={day}
                className="grid grid-cols-[44px_repeat(10,1fr)] gap-1.5 items-center"
              >
                <span className="text-[11px] uppercase tracking-wider font-semibold text-white/50">
                  {day}
                </span>
                {HOURS.map((_, hIdx) => {
                  const intensity = densityFor(dayIdx, hIdx);
                  const bookings = Math.round(intensity * 24 * factor);
                  return (
                    <div
                      key={hIdx}
                      className="group relative h-8 rounded-md border border-white/[0.04] cursor-pointer transition-transform hover:scale-105 active:scale-95"
                      style={{ backgroundColor: tealAt(intensity) }}
                      title={`${day} ${HOURS[hIdx]} · ${bookings} bookings`}
                    >
                      <div className="pointer-events-none opacity-0 group-hover:opacity-100 group-active:opacity-100 absolute -top-9 left-1/2 -translate-x-1/2 whitespace-nowrap z-10 transition">
                        <div className="rounded-md border border-white/[0.08] bg-[#111113]/95 backdrop-blur shadow-xl px-2 py-1 text-[10px]">
                          <span className="text-white/50">{day} {HOURS[hIdx]} · </span>
                          <span className="text-white font-semibold">{bookings} bookings</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>
      <p className="mt-3 pt-3 border-t border-white/[0.06] text-[11px] text-white/40">
        Times shown in CAT (Africa/Harare). Tap a cell on mobile to see exact count.
      </p>
    </div>
  );
}

function HeatmapLegend() {
  return (
    <div className="flex items-center gap-2 text-[11px] text-white/50">
      <span>Less</span>
      <div className="flex items-center gap-0.5">
        {[0.06, 0.22, 0.38, 0.55, 0.72, 0.9].map((i) => (
          <span
            key={i}
            className="w-3.5 h-3.5 rounded-sm border border-white/[0.04]"
            style={{ backgroundColor: tealAt(i) }}
          />
        ))}
      </div>
      <span>More</span>
    </div>
  );
}

// ---- Geo list ----

function GeoList({ factor }: { factor: number }) {
  const max = CITIES[0]!.patients;
  return (
    <ul className="space-y-2.5">
      {CITIES.map((c, i) => {
        const patients = Math.round(c.patients * factor);
        const doctors = Math.max(1, Math.round(c.doctors * factor));
        const pct = (c.patients / max) * 100;
        return (
          <li
            key={c.city}
            className="bg-input border border-white/[0.06] rounded-lg p-3.5 hover:border-white/15 transition group"
          >
            <div className="flex items-center gap-3">
              <span className="grid place-items-center w-8 h-8 rounded-lg bg-accent/10 border border-accent/30 text-accent shrink-0">
                <MapPin className="w-4 h-4" />
              </span>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-white truncate">
                    {c.city}
                  </p>
                  <span className="text-xs font-semibold text-accent tabular-nums">
                    {c.share.toFixed(1)}%
                  </span>
                </div>
                <div className="mt-1 flex items-center gap-3 text-xs text-white/55">
                  <span className="inline-flex items-center gap-1">
                    <Users className="w-3 h-3" />
                    <span className="text-white/80 font-medium tabular-nums">
                      {patients.toLocaleString()}
                    </span>{" "}
                    patients
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Stethoscope className="w-3 h-3" />
                    <span className="text-white/80 font-medium tabular-nums">
                      {doctors}
                    </span>{" "}
                    doctors
                  </span>
                </div>
                <div className="mt-2 h-1 rounded-full bg-card overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-accent to-sky-400 transition-all"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
              <span className="text-[10px] uppercase tracking-wider font-semibold text-white/40 shrink-0">
                #{i + 1}
              </span>
            </div>
          </li>
        );
      })}
      <li className="pt-2 flex items-center justify-between text-xs">
        <span className="inline-flex items-center gap-1.5 text-white/50">
          <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />
          54.7% of patients are based in Harare
        </span>
        <button className="text-accent hover:underline">View map →</button>
      </li>
    </ul>
  );
}

// ---- shared dark tooltip ----

function DarkTooltip({
  active,
  payload,
  label,
  prefix = "",
}: TooltipProps<number, string> & { prefix?: string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-white/[0.08] bg-[#111113]/95 backdrop-blur shadow-2xl px-3 py-2">
      <p className="text-[11px] uppercase tracking-wider text-white/50 mb-1">
        {label}
      </p>
      {payload.map((p, i) => (
        <div key={i} className="flex items-center gap-2 text-xs">
          <span
            className="w-2 h-2 rounded-full"
            style={{ backgroundColor: p.color }}
          />
          <span className="text-white/70">{p.name}:</span>
          <span className="text-white font-semibold tabular-nums">
            {prefix}
            {(p.value as number).toLocaleString()}
          </span>
        </div>
      ))}
    </div>
  );
}
