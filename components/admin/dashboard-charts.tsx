"use client";

import {
  ResponsiveContainer,
  LineChart,
  Line,
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  type TooltipProps,
} from "recharts";

// ----- 30 days of appointments (deterministic) -----
function buildAppointmentsSeries() {
  const today = new Date();
  const out: { date: string; label: string; appts: number }[] = [];
  for (let i = 29; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    const wd = d.getDay();
    const isWeekend = wd === 0 || wd === 6;
    // Deterministic noise from date components
    const noise = ((d.getDate() * 13 + d.getMonth() * 7) % 11) - 5;
    const base = isWeekend ? 32 : 78;
    const trend = (29 - i) * 0.6;
    const value = Math.max(15, Math.round(base + noise + trend));
    out.push({
      date: d.toISOString().slice(0, 10),
      label: d.toLocaleDateString("en-US", { month: "short", day: "numeric" }),
      appts: value,
    });
  }
  return out;
}

const APPTS_SERIES = buildAppointmentsSeries();

const SPECIALITIES = [
  { name: "General", count: 412 },
  { name: "Pediatrics", count: 354 },
  { name: "Obstetrics", count: 291 },
  { name: "Cardiology", count: 248 },
  { name: "Dermatology", count: 196 },
  { name: "Psychiatry", count: 174 },
  { name: "Dentistry", count: 158 },
  { name: "Orthopedics", count: 122 },
];

const CONSULT_TYPES = [
  { name: "In-person", value: 68, color: "#2DD4BF" },
  { name: "Online", value: 32, color: "#38BDF8" },
];

// ===== Components =====

export function AppointmentsLineChart() {
  return (
    <div className="h-[300px]">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart
          data={APPTS_SERIES}
          margin={{ top: 10, right: 16, left: 0, bottom: 0 }}
        >
          <defs>
            <linearGradient id="apptArea" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#2DD4BF" stopOpacity={0.4} />
              <stop offset="100%" stopColor="#2DD4BF" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="rgba(255,255,255,0.05)" vertical={false} />
          <XAxis
            dataKey="label"
            stroke="rgba(255,255,255,0.4)"
            tick={{ fill: "rgba(255,255,255,0.5)", fontSize: 11 }}
            axisLine={{ stroke: "rgba(255,255,255,0.06)" }}
            tickLine={false}
            interval={3}
          />
          <YAxis
            stroke="rgba(255,255,255,0.4)"
            tick={{ fill: "rgba(255,255,255,0.5)", fontSize: 11 }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            content={<DarkTooltip />}
            cursor={{ stroke: "rgba(45,212,191,0.35)", strokeWidth: 1 }}
          />
          <Area
            type="monotone"
            dataKey="appts"
            name="Appointments"
            stroke="#2DD4BF"
            strokeWidth={2.5}
            fill="url(#apptArea)"
            dot={false}
            activeDot={{ r: 5, fill: "#2DD4BF", strokeWidth: 3, stroke: "#09090B" }}
            isAnimationActive
            animationDuration={1100}
            animationEasing="ease-out"
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function SpecialityBarChart() {
  return (
    <div className="h-[300px]">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={SPECIALITIES}
          layout="vertical"
          margin={{ top: 6, right: 16, left: 6, bottom: 0 }}
        >
          <defs>
            <linearGradient id="specBar" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#2DD4BF" stopOpacity={0.95} />
              <stop offset="100%" stopColor="#38BDF8" stopOpacity={0.95} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="rgba(255,255,255,0.05)" horizontal={false} />
          <XAxis
            type="number"
            stroke="rgba(255,255,255,0.4)"
            tick={{ fill: "rgba(255,255,255,0.5)", fontSize: 11 }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            type="category"
            dataKey="name"
            stroke="rgba(255,255,255,0.4)"
            tick={{ fill: "rgba(255,255,255,0.7)", fontSize: 12 }}
            axisLine={false}
            tickLine={false}
            width={92}
          />
          <Tooltip
            content={<DarkTooltip />}
            cursor={{ fill: "rgba(255,255,255,0.03)" }}
          />
          <Bar
            dataKey="count"
            name="Appointments"
            fill="url(#specBar)"
            radius={[4, 4, 4, 4]}
            isAnimationActive
            animationDuration={1000}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function ConsultTypesDonut() {
  const total = CONSULT_TYPES.reduce((s, c) => s + c.value, 0);
  return (
    <div className="relative">
      <div className="h-[260px]">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={CONSULT_TYPES}
              cx="50%"
              cy="50%"
              innerRadius={62}
              outerRadius={92}
              paddingAngle={3}
              dataKey="value"
              isAnimationActive
              animationDuration={1100}
              stroke="none"
            >
              {CONSULT_TYPES.map((entry, i) => (
                <Cell key={i} fill={entry.color} />
              ))}
            </Pie>
            <Tooltip content={<DarkTooltip suffix="%" />} />
          </PieChart>
        </ResponsiveContainer>
        {/* Center label */}
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <div className="text-center">
            <p className="text-[11px] uppercase tracking-wider text-white/50">
              Total
            </p>
            <p className="font-display font-bold text-2xl text-white">
              {total}%
            </p>
          </div>
        </div>
      </div>
      {/* Legend */}
      <ul className="mt-2 grid grid-cols-2 gap-2">
        {CONSULT_TYPES.map((c) => (
          <li
            key={c.name}
            className="flex items-center justify-between bg-input border border-white/[0.06] rounded-lg px-3 py-2"
          >
            <span className="inline-flex items-center gap-2 text-xs text-white/70">
              <span
                className="w-2.5 h-2.5 rounded-full"
                style={{ backgroundColor: c.color }}
              />
              {c.name}
            </span>
            <span className="text-sm font-semibold text-white tabular-nums">
              {c.value}%
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function DarkTooltip({
  active,
  payload,
  label,
  suffix = "",
}: TooltipProps<number, string> & { suffix?: string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-white/[0.08] bg-[#111113]/95 backdrop-blur shadow-2xl px-3 py-2">
      {label && (
        <p className="text-[11px] uppercase tracking-wider text-white/50 mb-1">
          {label}
        </p>
      )}
      {payload.map((p, i) => (
        <div key={i} className="flex items-center gap-2 text-xs">
          <span
            className="w-2 h-2 rounded-full"
            style={{ backgroundColor: p.color || (p.payload as { color?: string })?.color }}
          />
          <span className="text-white/70">{p.name}:</span>
          <span className="text-white font-semibold tabular-nums">
            {p.value}
            {suffix}
          </span>
        </div>
      ))}
    </div>
  );
}
