import { ArrowUpRight, type LucideIcon } from "lucide-react";

const TONES = {
  teal: {
    bg: "bg-accent/10",
    text: "text-accent",
    border: "border-accent/30",
    glow: "bg-accent/15",
  },
  amber: {
    bg: "bg-amber-500/10",
    text: "text-amber-400",
    border: "border-amber-500/30",
    glow: "bg-amber-500/15",
  },
  green: {
    bg: "bg-emerald-500/10",
    text: "text-emerald-400",
    border: "border-emerald-500/30",
    glow: "bg-emerald-500/15",
  },
  star: {
    bg: "bg-amber-500/10",
    text: "text-amber-400",
    border: "border-amber-500/30",
    glow: "bg-amber-500/15",
  },
} as const;

export type MetricTone = keyof typeof TONES;

export function MetricCard({
  label,
  value,
  delta,
  deltaPositive = true,
  icon: Icon,
  tone,
  hint,
}: {
  label: string;
  value: string | number;
  delta?: string;
  deltaPositive?: boolean;
  icon: LucideIcon;
  tone: MetricTone;
  hint?: string;
}) {
  const t = TONES[tone];
  return (
    <div className="relative overflow-hidden bg-[#111113] border border-white/[0.06] rounded-[14px] p-5">
      <div className={`absolute -top-12 -right-12 w-32 h-32 ${t.glow} blur-3xl rounded-full pointer-events-none`} />
      <div className="relative">
        <div className="flex items-center justify-between">
          <span className={`grid place-items-center w-10 h-10 rounded-xl border ${t.bg} ${t.border} ${t.text}`}>
            <Icon className="w-4 h-4" />
          </span>
          {delta && (
            <span
              className={`inline-flex items-center gap-0.5 text-[11px] font-medium ${
                deltaPositive ? "text-emerald-400" : "text-red-400"
              }`}
            >
              <ArrowUpRight
                className={`w-3 h-3 ${deltaPositive ? "" : "rotate-90"}`}
              />
              {delta}
            </span>
          )}
        </div>
        <p className="mt-4 text-xs uppercase tracking-wider text-white/50">
          {label}
        </p>
        <p className={`mt-1 font-display text-3xl font-bold tracking-tight ${t.text}`}>
          {value}
        </p>
        {hint && <p className="mt-1 text-[11px] text-white/40">{hint}</p>}
      </div>
    </div>
  );
}
