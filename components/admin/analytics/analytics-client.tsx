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

const HOURS = [
  "8AM",
  "9AM",
  "10AM",
  "11AM",
  "12PM",
  "1PM",
  "2PM",
  "3PM",
  "4PM",
  "5PM",
];
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

// Density 0..1 — peaks 9-11AM and 2-4PM, weekends quieter
function densityFor(dayIdx: number, hourIdx: number): number {
  const h = hourIdx; // 0..9 -> 8AM..5PM
  const morningPeak = Math.exp(-Math.pow(h - 2, 2) / 2.2);
  const afternoonPeak = 0.85 * Math.exp(-Math.pow(h - 7, 2) / 2.5);
  const noonDip = h === 4 ? 0.3 : 1; // lunch
  const dayFactor = dayIdx === 6 ? 0.05 : dayIdx === 5 ? 0.55 : 1; // Sun closed, Sat half
  // tiny noise from indices
  const noise = (((dayIdx * 7 + hourIdx * 13) % 11) - 5) / 80;
  return Math.max(
    0,
    Math.min(1, (morningPeak + afternoonPeak) * noonDip * dayFactor + noise),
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
  const [range, setRange] = useState("12");
  const [from, setFrom] = useState(0);
  const [to, setTo] = useState(11);
  const start = range === "custom" ? from : 12 - Number(range);
  const end = range === "custom" ? to + 1 : 12;
  const patientSeries = PATIENT_GROWTH.slice(start, end);
  const revenueSeries = REVENUE.slice(start, end);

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

  return (
    <div className="space-y-6 max-w-[1500px] mx-auto">
      {/* Header */}
      <div className="flex items-end justify-between gap-4 flex-wrap">
        <div>
          <h1 className="font-sans text-2xl md:text-3xl font-bold tracking-tight">
            Analytics
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Platform activity from May 2025 to April 2026.
          </p>
        </div>
        <div className="staff-report-filters">
          <label>
            Chart period
            <select value={range} onChange={(e) => setRange(e.target.value)}>
              <option value="3">Last 3 months</option>
              <option value="6">Last 6 months</option>
              <option value="12">Full year</option>
              <option value="custom">Custom months</option>
            </select>
          </label>
          {range === "custom" && (
            <>
              <label>
                From
                <select
                  value={from}
                  onChange={(e) => {
                    const index = Number(e.target.value);
                    setFrom(index);
                    setTo(Math.max(to, index));
                  }}
                >
                  {PATIENT_GROWTH.map((item, index) => (
                    <option key={item.month} value={index}>
                      {item.month} {index < 8 ? "2025" : "2026"}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                To
                <select
                  value={to}
                  onChange={(e) => setTo(Number(e.target.value))}
                >
                  {PATIENT_GROWTH.map((item, index) => (
                    <option
                      disabled={index < from}
                      key={item.month}
                      value={index}
                    >
                      {item.month} {index < 8 ? "2025" : "2026"}
                    </option>
                  ))}
                </select>
              </label>
            </>
          )}
        </div>
      </div>

      {/* Top: area + bar */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ChartCard
          title="Patient growth"
          subtitle="New patients per month"
          legend={
            <span className="inline-flex items-center gap-2 text-xs text-slate-600">
              <span className="w-2.5 h-2.5 rounded-full bg-teal-800" />
              Patients
            </span>
          }
        >
          <div className="h-[300px]">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={patientSeries}
                margin={{ top: 10, right: 16, left: 0, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="patientArea" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#006963" stopOpacity={0.55} />
                    <stop offset="100%" stopColor="#006963" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="#dce3df" vertical={false} />
                <XAxis
                  dataKey="month"
                  stroke="#526574"
                  tick={{ fill: "#526574", fontSize: 11 }}
                  axisLine={{ stroke: "#dce3df" }}
                  tickLine={false}
                />
                <YAxis
                  stroke="#526574"
                  tick={{ fill: "#526574", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  content={<ChartTooltip />}
                  cursor={{ stroke: "rgba(0,105,99,0.35)" }}
                />
                <Area
                  type="monotone"
                  dataKey="value"
                  name="Patients"
                  stroke="#006963"
                  strokeWidth={2.5}
                  fill="url(#patientArea)"
                  dot={false}
                  activeDot={{
                    r: 5,
                    fill: "#006963",
                    strokeWidth: 3,
                    stroke: "#ffffff",
                  }}
                  isAnimationActive
                  animationDuration={1100}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>

        <ChartCard
          title="Monthly revenue"
          subtitle="Revenue per month (USD)"
          legend={
            <span className="inline-flex items-center gap-2 text-xs text-slate-600">
              <span className="w-2.5 h-2.5 rounded-full bg-sky-700" />
              Revenue
            </span>
          }
        >
          <div className="h-[300px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={revenueSeries}
                margin={{ top: 10, right: 8, left: 0, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="revBar" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#37647a" stopOpacity={0.95} />
                    <stop offset="100%" stopColor="#37647a" stopOpacity={0.7} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="#dce3df" vertical={false} />
                <XAxis
                  dataKey="month"
                  stroke="#526574"
                  tick={{ fill: "#526574", fontSize: 11 }}
                  axisLine={{ stroke: "#dce3df" }}
                  tickLine={false}
                />
                <YAxis
                  stroke="#526574"
                  tick={{ fill: "#526574", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => `$${(v / 1000).toFixed(0)}k`}
                />
                <Tooltip
                  content={<ChartTooltip prefix="$" />}
                  cursor={{ fill: "#ecf1ed" }}
                />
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
        subtitle="Ranked by rating, then patient count"
        legend={
          <span className="inline-flex items-center gap-1.5 text-xs text-slate-600">
            <Trophy className="w-3.5 h-3.5 text-amber-800" />
            {topDoctors.length} active doctors
          </span>
        }
      >
        {/* Desktop table */}
        <div className="hidden lg:block">
          <div className="grid grid-cols-[60px_1.6fr_1fr_120px_140px_1fr] gap-3 px-1 py-2 text-[11px] uppercase tracking-wider font-semibold text-slate-600 border-b border-stone-200">
            <span>Rank</span>
            <span>Doctor</span>
            <span>Speciality</span>
            <span>Rating</span>
            <span>Bookings</span>
            <span>Performance</span>
          </div>
          <ul className="divide-y divide-stone-200">
            {topDoctors.map((d) => (
              <DoctorLeaderRow
                key={d.id}
                d={d}
                max={Math.max(...topDoctors.map((doctor) => doctor.bookings))}
              />
            ))}
          </ul>
        </div>
        {/* Mobile list */}
        <ul className="lg:hidden divide-y divide-stone-200">
          {topDoctors.map((d) => (
            <DoctorLeaderCard
              key={d.id}
              d={d}
              max={Math.max(...topDoctors.map((doctor) => doctor.bookings))}
            />
          ))}
        </ul>
      </ChartCard>

      {/* Heatmap + Geo */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] gap-6">
        <ChartCard
          title="Busiest hours"
          subtitle="Booking density by day & hour"
          legend={<HeatmapLegend />}
        >
          <Heatmap />
        </ChartCard>

        <ChartCard
          title="Geographic distribution"
          subtitle="Patients & doctors by city"
        >
          <GeoList />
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
    <section className="bg-white border border-stone-200 rounded-md p-5 md:p-6">
      <header className="flex items-start justify-between gap-3 mb-4 flex-wrap">
        <div>
          <h2 className="font-sans font-semibold text-base">{title}</h2>
          {subtitle && (
            <p className="text-xs text-slate-600 mt-0.5">{subtitle}</p>
          )}
        </div>
        {legend}
      </header>
      {children}
    </section>
  );
}

function rankIcon(rank: number) {
  if (rank === 1) return <Crown className="w-4 h-4 text-amber-800" />;
  if (rank === 2) return <Trophy className="w-4 h-4 text-slate-600" />;
  if (rank === 3) return <Medal className="w-4 h-4 text-orange-800" />;
  return null;
}
function rankClass(rank: number) {
  if (rank === 1) return "bg-amber-300/15 text-amber-800 border-amber-300/30";
  if (rank === 2) return "bg-zinc-300/10 text-slate-600 border-zinc-300/30";
  if (rank === 3)
    return "bg-orange-400/15 text-orange-800 border-orange-400/30";
  return "bg-stone-50 text-slate-600 border-stone-200";
}

function DoctorLeaderRow({
  d,
  max,
}: {
  d: ReturnType<typeof buildAdminDoctors>[number] & {
    rank: number;
    bookings: number;
  };
  max: number;
}) {
  const pct = (d.bookings / max) * 100;
  return (
    <li className="grid grid-cols-[60px_1.6fr_1fr_120px_140px_1fr] gap-3 px-1 py-3 items-center hover:bg-stone-50 transition rounded-md">
      <span
        className={`inline-flex items-center justify-center gap-1 w-10 h-7 rounded-md border text-xs font-bold ${rankClass(
          d.rank,
        )}`}
      >
        {rankIcon(d.rank)}
        {d.rank}
      </span>
      <div className="flex items-center gap-3 min-w-0">
        <span className="grid place-items-center w-9 h-9 rounded-full bg-emerald-100 font-sans font-semibold text-xs text-slate-900 shrink-0">
          {d.avatar}
        </span>
        <div className="min-w-0">
          <p className="text-sm font-medium text-slate-900 truncate">
            {d.name}
          </p>
          <p className="text-xs text-slate-600 truncate">
            {d.location}, {d.city}
          </p>
        </div>
      </div>
      <span className="text-sm text-slate-600 truncate">{d.speciality}</span>
      <span className="inline-flex items-center gap-1 text-sm">
        <Star className="w-3.5 h-3.5 text-amber-800 fill-amber-600" />
        <span className="font-semibold tabular-nums text-slate-900">
          {d.rating.toFixed(1)}
        </span>
        <span className="text-slate-600 text-xs ml-1">({d.reviews})</span>
      </span>
      <span className="text-sm font-semibold text-slate-900 tabular-nums">
        {d.bookings.toLocaleString()}
      </span>
      <div className="flex items-center gap-2 min-w-0">
        <div className="flex-1 h-1.5 rounded-full bg-stone-100 overflow-hidden">
          <div
            className="h-full rounded-full bg-teal-700"
            style={{ width: `${pct}%` }}
          />
        </div>
        <span className="text-[10px] text-slate-600 tabular-nums shrink-0">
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
  d: ReturnType<typeof buildAdminDoctors>[number] & {
    rank: number;
    bookings: number;
  };
  max: number;
}) {
  const pct = (d.bookings / max) * 100;
  return (
    <li className="flex items-center gap-3 py-3">
      <span
        className={`inline-flex items-center justify-center gap-0.5 w-9 h-9 rounded-md border text-xs font-bold shrink-0 ${rankClass(
          d.rank,
        )}`}
      >
        {rankIcon(d.rank) ?? d.rank}
      </span>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold text-slate-900 truncate">
          {d.name}
        </p>
        <p className="text-xs text-slate-600 truncate">{d.speciality}</p>
        <div className="mt-1 flex items-center gap-3 text-xs">
          <span className="inline-flex items-center gap-1">
            <Star className="w-3 h-3 text-amber-800 fill-amber-600" />
            <span className="font-semibold text-slate-900">
              {d.rating.toFixed(1)}
            </span>
          </span>
          <span className="text-slate-600">
            {d.bookings.toLocaleString()} bookings
          </span>
        </div>
        <div className="mt-1.5 h-1 rounded-full bg-stone-100 overflow-hidden">
          <div
            className="h-full rounded-full bg-teal-700"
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
  return `rgba(0, 105, 99, ${a.toFixed(2)})`;
}

function Heatmap() {
  return (
    <div
      className="staff-heatmap-scroll"
      role="region"
      aria-label="Hourly booking counts"
      tabIndex={0}
    >
      <table className="staff-heatmap">
        <caption className="sr-only">
          Sample bookings by weekday and hour, Central Africa Time
        </caption>
        <thead>
          <tr>
            <th scope="col">Day</th>
            {HOURS.map((hour) => (
              <th key={hour} scope="col">
                {hour}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {DAYS.map((day, dayIndex) => (
            <tr key={day}>
              <th scope="row">{day}</th>
              {HOURS.map((hour, hourIndex) => {
                const intensity = densityFor(dayIndex, hourIndex);
                return (
                  <td
                    key={hour}
                    style={{
                      background: tealAt(intensity),
                      color: intensity > 0.53 ? "white" : "#172d3d",
                    }}
                  >
                    {Math.round(intensity * 24)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function HeatmapLegend() {
  return (
    <div className="flex items-center gap-2 text-[11px] text-slate-600">
      <span>Less</span>
      <div className="flex items-center gap-0.5">
        {[0.06, 0.22, 0.38, 0.55, 0.72, 0.9].map((i) => (
          <span
            key={i}
            className="w-3.5 h-3.5 rounded-sm border border-stone-200"
            style={{ backgroundColor: tealAt(i) }}
          />
        ))}
      </div>
      <span>More</span>
    </div>
  );
}

// ---- Geo list ----

function GeoList() {
  const max = CITIES[0]!.patients;
  return (
    <ul className="space-y-2.5">
      {CITIES.map((c, i) => {
        const patients = c.patients;
        const doctors = c.doctors;
        const pct = (c.patients / max) * 100;
        return (
          <li
            key={c.city}
            className="bg-stone-50 border border-stone-200 rounded-lg p-3.5 hover:border-slate-300 transition group"
          >
            <div className="flex items-center gap-3">
              <span className="grid place-items-center w-8 h-8 rounded-lg bg-teal-50 border border-teal-200 text-teal-800 shrink-0">
                <MapPin className="w-4 h-4" />
              </span>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-slate-900 truncate">
                    {c.city}
                  </p>
                  <span className="text-xs font-semibold text-teal-800 tabular-nums">
                    {c.share.toFixed(1)}%
                  </span>
                </div>
                <div className="mt-1 flex items-center gap-3 text-xs text-slate-600">
                  <span className="inline-flex items-center gap-1">
                    <Users className="w-3 h-3" />
                    <span className="text-slate-600 font-medium tabular-nums">
                      {patients.toLocaleString()}
                    </span>{" "}
                    patients
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Stethoscope className="w-3 h-3" />
                    <span className="text-slate-600 font-medium tabular-nums">
                      {doctors}
                    </span>{" "}
                    doctors
                  </span>
                </div>
                <div className="mt-2 h-1 rounded-full bg-stone-100 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-teal-700 transition-all"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
              <span className="text-[10px] uppercase tracking-wider font-semibold text-slate-600 shrink-0">
                #{i + 1}
              </span>
            </div>
          </li>
        );
      })}
      <li className="pt-2 flex items-center justify-between text-xs">
        <span className="inline-flex items-center gap-1.5 text-slate-600">
          <TrendingUp className="w-3.5 h-3.5 text-emerald-800" />
          54.7% of patients are based in Harare
        </span>
      </li>
    </ul>
  );
}

// ---- chart tooltip ----

function ChartTooltip({
  active,
  payload,
  label,
  prefix = "",
}: TooltipProps<number, string> & { prefix?: string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-stone-200 bg-white backdrop-blur shadow-md px-3 py-2">
      <p className="text-[11px] uppercase tracking-wider text-slate-600 mb-1">
        {label}
      </p>
      {payload.map((p, i) => (
        <div key={i} className="flex items-center gap-2 text-xs">
          <span
            className="w-2 h-2 rounded-full"
            style={{ backgroundColor: p.color }}
          />
          <span className="text-slate-600">{p.name}:</span>
          <span className="text-slate-900 font-semibold tabular-nums">
            {prefix}
            {(p.value as number).toLocaleString()}
          </span>
        </div>
      ))}
    </div>
  );
}
