"use client";

import { useState } from "react";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  BarChart,
  Bar,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  type TooltipProps,
} from "recharts";
import {
  TrendingUp,
  TrendingDown,
  Wallet,
  Calendar,
  Layers,
  Download,
  ArrowUpRight,
  Stethoscope,
  Video,
} from "lucide-react";

const MONTHLY = [
  { month: "Nov", amount: 1980 },
  { month: "Dec", amount: 2210 },
  { month: "Jan", amount: 2050 },
  { month: "Feb", amount: 2480 },
  { month: "Mar", amount: 2780 },
  { month: "Apr", amount: 2340 },
];

const BY_TYPE = [
  { name: "Mon", inPerson: 220, online: 80 },
  { name: "Tue", inPerson: 180, online: 120 },
  { name: "Wed", inPerson: 260, online: 60 },
  { name: "Thu", inPerson: 200, online: 140 },
  { name: "Fri", inPerson: 290, online: 100 },
  { name: "Sat", inPerson: 150, online: 40 },
];

type Tx = {
  id: string;
  date: string;
  patient: string;
  amount: number;
  type: "In-person" | "Online";
  status: "paid" | "pending";
  method: "EcoCash" | "OneMoney" | "Cash";
};

const TXNS: Tx[] = [
  { id: "MBZ-04821", date: "Apr 26, 2026", patient: "Rumbi Chikwanha", amount: 40, type: "In-person", status: "paid", method: "EcoCash" },
  { id: "MBZ-04820", date: "Apr 26, 2026", patient: "Tatenda Nyoni", amount: 35, type: "Online", status: "paid", method: "OneMoney" },
  { id: "MBZ-04818", date: "Apr 25, 2026", patient: "Chipo Mureza", amount: 45, type: "In-person", status: "paid", method: "Cash" },
  { id: "MBZ-04817", date: "Apr 25, 2026", patient: "Farai Madzonga", amount: 35, type: "Online", status: "pending", method: "EcoCash" },
  { id: "MBZ-04815", date: "Apr 24, 2026", patient: "Memory Banda", amount: 50, type: "In-person", status: "paid", method: "EcoCash" },
  { id: "MBZ-04814", date: "Apr 24, 2026", patient: "Tinashe Moyo", amount: 35, type: "Online", status: "paid", method: "OneMoney" },
  { id: "MBZ-04812", date: "Apr 23, 2026", patient: "Brian Ncube", amount: 40, type: "In-person", status: "paid", method: "Cash" },
  { id: "MBZ-04810", date: "Apr 23, 2026", patient: "Vimbai Sibanda", amount: 35, type: "Online", status: "pending", method: "EcoCash" },
  { id: "MBZ-04808", date: "Apr 22, 2026", patient: "Nyasha Hove", amount: 45, type: "In-person", status: "paid", method: "EcoCash" },
  { id: "MBZ-04805", date: "Apr 22, 2026", patient: "Tapiwa Dzimati", amount: 40, type: "In-person", status: "paid", method: "Cash" },
];

export function EarningsClient() {
  const [filter, setFilter] = useState<"all" | "paid" | "pending">("all");

  const txns = TXNS.filter((t) => (filter === "all" ? true : t.status === filter));

  return (
    <div className="space-y-6 max-w-[1400px] mx-auto">
      <div className="flex items-end justify-between gap-4 flex-wrap">
        <div>
          <h1 className="font-display text-2xl md:text-3xl font-bold tracking-tight">
            Earnings
          </h1>
          <p className="text-sm text-white/60 mt-1">
            Track your consultation revenue, trends and transactions.
          </p>
        </div>
        <button className="h-10 px-4 rounded-lg bg-input border border-white/[0.06] text-sm text-white/80 hover:border-white/20 inline-flex items-center gap-2">
          <Download className="w-4 h-4" />
          Export CSV
        </button>
      </div>

      {/* Top cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <BigStat
          label="This Month"
          value="$2,340"
          delta="-15.8%"
          deltaPositive={false}
          tone="teal"
          icon={Calendar}
          hint="Apr 1 – Apr 30"
        />
        <BigStat
          label="Last Month"
          value="$2,780"
          delta="+10.7%"
          deltaPositive
          tone="amber"
          icon={Wallet}
          hint="Mar 2026"
        />
        <BigStat
          label="Total Earned"
          value="$18,450"
          delta="+24.3%"
          deltaPositive
          tone="green"
          icon={Layers}
          hint="All time"
        />
      </div>

      {/* Charts */}
      <div className="grid lg:grid-cols-[1.7fr_1fr] gap-6">
        <ChartCard
          title="Monthly earnings"
          subtitle="Last 6 months"
          right={
            <span className="inline-flex items-center gap-2 text-xs text-white/60">
              <span className="w-2.5 h-2.5 rounded-full bg-accent" />
              Earnings
            </span>
          }
        >
          <div className="h-[280px]">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={MONTHLY} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="lineGlow" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#2DD4BF" stopOpacity={0.35} />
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
                  tickFormatter={(v) => `$${v}`}
                />
                <Tooltip content={<DarkTooltip prefix="$" />} cursor={{ stroke: "rgba(45,212,191,0.3)", strokeWidth: 1 }} />
                <Line
                  type="monotone"
                  dataKey="amount"
                  stroke="#2DD4BF"
                  strokeWidth={2.5}
                  dot={{ r: 4, fill: "#2DD4BF", strokeWidth: 2, stroke: "#09090B" }}
                  activeDot={{ r: 6, fill: "#2DD4BF", strokeWidth: 3, stroke: "#09090B" }}
                  fill="url(#lineGlow)"
                  isAnimationActive
                  animationDuration={1100}
                  animationEasing="ease-out"
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>

        <ChartCard
          title="By consultation type"
          subtitle="This week"
          right={
            <div className="flex items-center gap-3 text-xs text-white/60">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-accent" /> In-person
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-sky-400" /> Online
              </span>
            </div>
          }
        >
          <div className="h-[280px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={BY_TYPE} margin={{ top: 10, right: 8, left: -12, bottom: 0 }} barCategoryGap={18}>
                <CartesianGrid stroke="rgba(255,255,255,0.05)" vertical={false} />
                <XAxis
                  dataKey="name"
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
                  tickFormatter={(v) => `$${v}`}
                />
                <Tooltip content={<DarkTooltip prefix="$" />} cursor={{ fill: "rgba(255,255,255,0.03)" }} />
                <Bar
                  dataKey="inPerson"
                  name="In-person"
                  fill="#2DD4BF"
                  radius={[4, 4, 0, 0]}
                  isAnimationActive
                  animationDuration={900}
                />
                <Bar
                  dataKey="online"
                  name="Online"
                  fill="#38BDF8"
                  radius={[4, 4, 0, 0]}
                  isAnimationActive
                  animationDuration={900}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>
      </div>

      {/* Transactions */}
      <section className="bg-[#111113] border border-white/[0.06] rounded-[14px]">
        <header className="px-5 md:px-6 py-4 flex items-center justify-between gap-3 flex-wrap border-b border-white/[0.06]">
          <div>
            <h2 className="font-display font-semibold text-base">Transactions</h2>
            <p className="text-xs text-white/50 mt-0.5">
              {txns.length} of {TXNS.length} payments
            </p>
          </div>
          <div className="flex items-center gap-1 bg-input border border-white/[0.06] rounded-lg p-1">
            {(["all", "paid", "pending"] as const).map((f) => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className={`h-7 px-3 rounded-md text-xs font-medium transition capitalize ${
                  filter === f
                    ? "bg-accent text-black"
                    : "text-white/60 hover:text-white"
                }`}
              >
                {f}
              </button>
            ))}
          </div>
        </header>

        {/* Table desktop */}
        <div className="hidden md:block">
          <div className="grid grid-cols-[120px_1.6fr_140px_120px_140px_110px] gap-3 px-6 py-3 border-b border-white/[0.06] text-[11px] uppercase tracking-wider font-semibold text-white/40">
            <span>Date</span>
            <span>Patient</span>
            <span>Reference</span>
            <span>Type</span>
            <span>Method</span>
            <span className="text-right">Amount</span>
          </div>
          <ul className="divide-y divide-white/[0.04]">
            {txns.map((t) => (
              <li
                key={t.id}
                className="grid grid-cols-[120px_1.6fr_140px_120px_140px_110px] gap-3 px-6 py-3.5 items-center hover:bg-white/[0.02] transition"
              >
                <span className="text-sm text-white/70">{t.date}</span>
                <span className="text-sm font-medium text-white truncate">
                  {t.patient}
                </span>
                <span className="text-xs font-mono text-white/50">{t.id}</span>
                <span className="inline-flex items-center gap-1.5 text-xs text-white/70">
                  {t.type === "Online" ? (
                    <Video className="w-3.5 h-3.5" />
                  ) : (
                    <Stethoscope className="w-3.5 h-3.5" />
                  )}
                  {t.type}
                </span>
                <span className="text-xs text-white/60">{t.method}</span>
                <span className="text-right">
                  <span className="font-display font-semibold tabular-nums">
                    ${t.amount}
                  </span>
                  <span
                    className={`block text-[10px] uppercase tracking-wider mt-0.5 font-semibold ${
                      t.status === "paid"
                        ? "text-emerald-400"
                        : "text-amber-400"
                    }`}
                  >
                    {t.status}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </div>

        {/* Mobile cards */}
        <ul className="md:hidden p-4 space-y-2">
          {txns.map((t) => (
            <li
              key={t.id}
              className="bg-input border border-white/[0.06] rounded-xl p-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-white truncate">
                    {t.patient}
                  </p>
                  <p className="text-xs text-white/50 mt-0.5">
                    {t.date} · {t.method}
                  </p>
                  <p className="font-mono text-[10px] text-white/40 mt-1">
                    {t.id}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <p className="font-display font-bold text-lg">${t.amount}</p>
                  <p
                    className={`text-[10px] uppercase tracking-wider font-semibold mt-0.5 ${
                      t.status === "paid"
                        ? "text-emerald-400"
                        : "text-amber-400"
                    }`}
                  >
                    {t.status}
                  </p>
                </div>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

// ---- helpers ----

function BigStat({
  label,
  value,
  delta,
  deltaPositive,
  tone,
  icon: Icon,
  hint,
}: {
  label: string;
  value: string;
  delta: string;
  deltaPositive: boolean;
  tone: "teal" | "amber" | "green";
  icon: typeof Wallet;
  hint: string;
}) {
  const map = {
    teal: { glow: "bg-accent/15", iconBg: "bg-accent/10 border-accent/30 text-accent" },
    amber: { glow: "bg-amber-500/15", iconBg: "bg-amber-500/10 border-amber-500/30 text-amber-400" },
    green: { glow: "bg-emerald-500/15", iconBg: "bg-emerald-500/10 border-emerald-500/30 text-emerald-400" },
  }[tone];
  return (
    <div className="relative overflow-hidden bg-[#111113] border border-white/[0.06] rounded-[14px] p-6">
      <div className={`absolute -top-16 -right-16 w-40 h-40 ${map.glow} blur-3xl rounded-full pointer-events-none`} />
      <div className="relative flex items-center justify-between">
        <span className={`grid place-items-center w-11 h-11 rounded-xl border ${map.iconBg}`}>
          <Icon className="w-5 h-5" />
        </span>
        <span
          className={`inline-flex items-center gap-0.5 text-xs font-semibold px-2 py-1 rounded-full ${
            deltaPositive
              ? "bg-emerald-500/10 text-emerald-400"
              : "bg-red-500/10 text-red-400"
          }`}
        >
          {deltaPositive ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
          {delta}
        </span>
      </div>
      <p className="mt-5 text-xs uppercase tracking-wider text-white/50">
        {label}
      </p>
      <p className="mt-1 font-display text-3xl md:text-4xl font-bold tracking-tight text-white">
        {value}
      </p>
      <p className="mt-1 text-[11px] text-white/40">{hint}</p>
    </div>
  );
}

function ChartCard({
  title,
  subtitle,
  right,
  children,
}: {
  title: string;
  subtitle?: string;
  right?: React.ReactNode;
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
        {right}
      </header>
      {children}
    </section>
  );
}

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
            {p.value}
          </span>
        </div>
      ))}
    </div>
  );
}
