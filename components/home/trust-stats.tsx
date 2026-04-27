"use client";

import { useEffect, useRef, useState } from "react";
import { motion, useInView } from "framer-motion";
import { ShieldCheck, CalendarCheck2, Star } from "lucide-react";

type Stat = {
  icon: typeof ShieldCheck;
  value: number;
  suffix: string;
  decimals?: number;
  label: string;
};

const stats: Stat[] = [
  { icon: ShieldCheck, value: 200, suffix: "+", label: "Verified Doctors" },
  { icon: CalendarCheck2, value: 15000, suffix: "+", label: "Appointments Booked" },
  { icon: Star, value: 4.8, suffix: "/5", decimals: 1, label: "Average Rating" },
];

function formatNumber(n: number, decimals = 0) {
  if (decimals > 0) return n.toFixed(decimals);
  return Math.floor(n).toLocaleString("en-US");
}

function CountUp({
  to,
  decimals = 0,
  duration = 1600,
  start,
}: {
  to: number;
  decimals?: number;
  duration?: number;
  start: boolean;
}) {
  const [val, setVal] = useState(0);
  useEffect(() => {
    if (!start) return;
    let raf = 0;
    const t0 = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - t0) / duration);
      // ease-out cubic
      const eased = 1 - Math.pow(1 - t, 3);
      setVal(eased * to);
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [start, to, duration]);
  return <>{formatNumber(val, decimals)}</>;
}

export function TrustStats() {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.4 });

  return (
    <section ref={ref} className="relative py-16 md:py-20 border-t border-white/[0.06]">
      <div className="max-w-7xl mx-auto px-6">
        <div className="grid md:grid-cols-3 gap-4 md:gap-5">
          {stats.map((s, i) => {
            const Icon = s.icon;
            return (
              <motion.div
                key={s.label}
                initial={{ opacity: 0, y: 20 }}
                animate={inView ? { opacity: 1, y: 0 } : {}}
                transition={{ duration: 0.5, delay: i * 0.12 }}
                className="relative overflow-hidden rounded-2xl bg-card/60 backdrop-blur-md border border-white/[0.06] p-7 hover:border-accent/40 transition-colors group"
              >
                <div className="absolute -top-16 -right-16 w-40 h-40 bg-accent/0 group-hover:bg-accent/10 blur-3xl transition-all" />
                <div className="relative flex items-start gap-4">
                  <div className="grid place-items-center w-11 h-11 rounded-xl bg-accent/10 border border-accent/30 text-accent shrink-0">
                    <Icon className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="font-display text-3xl md:text-4xl font-bold tracking-tight">
                      <CountUp to={s.value} decimals={s.decimals ?? 0} start={inView} />
                      <span className="text-accent">{s.suffix}</span>
                    </div>
                    <div className="mt-1 text-sm text-white/60">{s.label}</div>
                  </div>
                </div>
              </motion.div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
