import { ArrowUpRight, ArrowDownRight, type LucideIcon } from "lucide-react";

const TONES = {
  teal: {
    icon: "bg-accent/10 border-accent/30 text-accent",
    glow: "bg-accent/15",
    value: "text-accent",
  },
  blue: {
    icon: "bg-sky-500/10 border-sky-500/30 text-sky-400",
    glow: "bg-sky-500/15",
    value: "text-sky-400",
  },
  green: {
    icon: "bg-emerald-500/10 border-emerald-500/30 text-emerald-400",
    glow: "bg-emerald-500/15",
    value: "text-emerald-400",
  },
  amber: {
    icon: "bg-amber-500/10 border-amber-500/30 text-amber-400",
    glow: "bg-amber-500/15",
    value: "text-amber-400",
  },
  violet: {
    icon: "bg-violet-500/10 border-violet-500/30 text-violet-400",
    glow: "bg-violet-500/15",
    value: "text-violet-400",
  },
} as const;

export type AdminTone = keyof typeof TONES;

export function AdminMetric({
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
  tone: AdminTone;
  hint?: string;
}) {
  const t = TONES[tone];
  const TrendIcon = deltaPositive ? ArrowUpRight : ArrowDownRight;
  return (
    <div className="relative overflow-hidden bg-[#111113] border border-white/[0.06] rounded-[14px] p-5">
      <div
        className={`absolute -top-12 -right-12 w-32 h-32 ${t.glow} blur-3xl rounded-full pointer-events-none`}
      />
      <div className="relative">
        <div className="flex items-center justify-between">
          <span className={`grid place-items-center w-10 h-10 rounded-xl border ${t.icon}`}>
            <Icon className="w-4 h-4" />
          </span>
          {delta && (
            <span
              className={`inline-flex items-center gap-0.5 text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                deltaPositive
                  ? "bg-emerald-500/10 text-emerald-400"
                  : "bg-red-500/10 text-red-400"
              }`}
            >
              <TrendIcon className="w-3 h-3" />
              {delta}
            </span>
          )}
        </div>
        <p className="mt-4 text-xs uppercase tracking-wider text-white/50">
          {label}
        </p>
        <p
          className={`mt-1 font-display text-3xl font-bold tracking-tight ${t.value}`}
        >
          {value}
        </p>
        {hint && <p className="mt-1 text-[11px] text-white/40">{hint}</p>}
      </div>
    </div>
  );
}
