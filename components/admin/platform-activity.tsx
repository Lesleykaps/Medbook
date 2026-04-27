import {
  UserPlus,
  CalendarPlus,
  CreditCard,
  Star,
  AlertTriangle,
  ShieldCheck,
  XCircle,
  Stethoscope,
  type LucideIcon,
} from "lucide-react";

type Event = {
  id: string;
  icon: LucideIcon;
  iconClass: string;
  title: React.ReactNode;
  meta: string;
  ago: string;
  ip?: string;
};

const EVENTS: Event[] = [
  {
    id: "1",
    icon: UserPlus,
    iconClass: "bg-sky-500/10 text-sky-400 border-sky-500/30",
    title: (
      <>
        New patient signup ·{" "}
        <span className="text-white font-semibold">Tinashe M.</span>
      </>
    ),
    meta: "Harare · iOS app",
    ago: "Just now",
    ip: "41.220.18.4",
  },
  {
    id: "2",
    icon: CalendarPlus,
    iconClass: "bg-accent/10 text-accent border-accent/30",
    title: (
      <>
        Booking <span className="font-mono text-white">#MBZ-04829</span>{" "}
        confirmed · Dr. Tendai Moyo
      </>
    ),
    meta: "Cardiology · Apr 28, 9:00 AM",
    ago: "2m ago",
  },
  {
    id: "3",
    icon: CreditCard,
    iconClass: "bg-emerald-500/10 text-emerald-400 border-emerald-500/30",
    title: (
      <>
        Payment received ·{" "}
        <span className="text-white font-semibold">$45.00</span> via EcoCash
      </>
    ),
    meta: "Patient: Rumbi C. · Dr. Mupasiri",
    ago: "11m ago",
  },
  {
    id: "4",
    icon: Stethoscope,
    iconClass: "bg-violet-500/10 text-violet-400 border-violet-500/30",
    title: (
      <>
        Doctor application submitted ·{" "}
        <span className="text-white font-semibold">Dr. Kuda Mhlanga</span>
      </>
    ),
    meta: "Speciality: Pulmonology · Bulawayo",
    ago: "27m ago",
  },
  {
    id: "5",
    icon: Star,
    iconClass: "bg-amber-500/10 text-amber-400 border-amber-500/30",
    title: (
      <>
        New 5-star review · Dr. Chipo Nyathi
      </>
    ),
    meta: "&ldquo;Excellent care, very thorough.&rdquo;",
    ago: "42m ago",
  },
  {
    id: "6",
    icon: ShieldCheck,
    iconClass: "bg-emerald-500/10 text-emerald-400 border-emerald-500/30",
    title: (
      <>
        Doctor verified ·{" "}
        <span className="text-white font-semibold">Dr. Farai Sibanda</span>
      </>
    ),
    meta: "MCAZ #14821 · Approved by admin",
    ago: "1h ago",
  },
  {
    id: "7",
    icon: AlertTriangle,
    iconClass: "bg-amber-500/10 text-amber-400 border-amber-500/30",
    title: (
      <>
        Failed payment retry ·{" "}
        <span className="font-mono text-white">#MBZ-04812</span>
      </>
    ),
    meta: "OneMoney · timed out · auto-retry scheduled",
    ago: "2h ago",
  },
  {
    id: "8",
    icon: XCircle,
    iconClass: "bg-red-500/10 text-red-400 border-red-500/30",
    title: (
      <>
        Booking cancelled by patient ·{" "}
        <span className="font-mono text-white">#MBZ-04802</span>
      </>
    ),
    meta: "Refund issued · $35.00",
    ago: "3h ago",
  },
  {
    id: "9",
    icon: UserPlus,
    iconClass: "bg-sky-500/10 text-sky-400 border-sky-500/30",
    title: (
      <>
        New patient signup ·{" "}
        <span className="text-white font-semibold">Memory B.</span>
      </>
    ),
    meta: "Mutare · Web",
    ago: "4h ago",
    ip: "102.176.4.92",
  },
  {
    id: "10",
    icon: CreditCard,
    iconClass: "bg-emerald-500/10 text-emerald-400 border-emerald-500/30",
    title: (
      <>
        Payout processed ·{" "}
        <span className="text-white font-semibold">$1,840</span> · 12 doctors
      </>
    ),
    meta: "Weekly settlement · EcoCash + bank",
    ago: "Yesterday",
  },
];

export function PlatformActivity() {
  return (
    <section className="bg-[#111113] border border-white/[0.06] rounded-[14px]">
      <header className="px-5 md:px-6 py-4 flex items-center justify-between border-b border-white/[0.06]">
        <div>
          <h2 className="font-display font-semibold text-base">
            Recent platform activity
          </h2>
          <p className="text-xs text-white/50 mt-0.5">
            Last 10 events across MedBook
          </p>
        </div>
        <button className="text-xs text-accent hover:underline">
          View all
        </button>
      </header>

      {/* Desktop table */}
      <div className="hidden md:block">
        <div className="grid grid-cols-[44px_1fr_1.1fr_120px_120px] gap-3 px-6 py-3 border-b border-white/[0.06] text-[11px] uppercase tracking-wider font-semibold text-white/40">
          <span></span>
          <span>Event</span>
          <span>Details</span>
          <span>IP</span>
          <span className="text-right">When</span>
        </div>
        <ul className="divide-y divide-white/[0.04]">
          {EVENTS.map((e) => {
            const Icon = e.icon;
            return (
              <li
                key={e.id}
                className="grid grid-cols-[44px_1fr_1.1fr_120px_120px] gap-3 px-6 py-3.5 items-center hover:bg-white/[0.02] transition"
              >
                <span
                  className={`grid place-items-center w-8 h-8 rounded-lg border shrink-0 ${e.iconClass}`}
                >
                  <Icon className="w-3.5 h-3.5" />
                </span>
                <span className="text-sm text-white/85 truncate">
                  {e.title}
                </span>
                <span
                  className="text-xs text-white/55 truncate"
                  dangerouslySetInnerHTML={{ __html: e.meta }}
                />
                <span className="text-xs font-mono text-white/40">
                  {e.ip ?? "—"}
                </span>
                <span className="text-right text-xs text-white/50 tabular-nums">
                  {e.ago}
                </span>
              </li>
            );
          })}
        </ul>
      </div>

      {/* Mobile list */}
      <ul className="md:hidden p-4 space-y-3">
        {EVENTS.map((e) => {
          const Icon = e.icon;
          return (
            <li key={e.id} className="flex items-start gap-3">
              <span
                className={`grid place-items-center w-9 h-9 rounded-lg border shrink-0 ${e.iconClass}`}
              >
                <Icon className="w-4 h-4" />
              </span>
              <div className="flex-1 min-w-0">
                <p className="text-sm text-white/85 leading-snug">
                  {e.title}
                </p>
                <p
                  className="text-xs text-white/50 mt-0.5"
                  dangerouslySetInnerHTML={{ __html: e.meta }}
                />
              </div>
              <span className="text-[11px] text-white/40 shrink-0 whitespace-nowrap">
                {e.ago}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
