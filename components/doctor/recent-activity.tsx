import { CalendarPlus, CreditCard, Star, MessageSquare, XCircle } from "lucide-react";

type Activity = {
  id: string;
  icon: typeof CalendarPlus;
  iconClass: string;
  title: React.ReactNode;
  meta: string;
  ago: string;
};

const ACTIVITIES: Activity[] = [
  {
    id: "1",
    icon: CalendarPlus,
    iconClass: "bg-accent/10 text-accent border-accent/30",
    title: (
      <>
        <span className="font-semibold text-white">Rumbi C.</span> booked an
        in-person appointment
      </>
    ),
    meta: "Tomorrow, 9:00 AM",
    ago: "2m ago",
  },
  {
    id: "2",
    icon: CreditCard,
    iconClass: "bg-emerald-500/10 text-emerald-400 border-emerald-500/30",
    title: (
      <>
        Payment received from{" "}
        <span className="font-semibold text-white">Tatenda N.</span>
      </>
    ),
    meta: "EcoCash · $40",
    ago: "18m ago",
  },
  {
    id: "3",
    icon: Star,
    iconClass: "bg-amber-500/10 text-amber-400 border-amber-500/30",
    title: (
      <>
        New review from <span className="font-semibold text-white">Chipo M.</span>
      </>
    ),
    meta: "5 stars · &ldquo;Excellent care, very thorough.&rdquo;",
    ago: "1h ago",
  },
  {
    id: "4",
    icon: MessageSquare,
    iconClass: "bg-sky-500/10 text-sky-400 border-sky-500/30",
    title: (
      <>
        New message from{" "}
        <span className="font-semibold text-white">Farai M.</span>
      </>
    ),
    meta: "Re: prescription refill",
    ago: "3h ago",
  },
  {
    id: "5",
    icon: XCircle,
    iconClass: "bg-red-500/10 text-red-400 border-red-500/30",
    title: (
      <>
        <span className="font-semibold text-white">Simba K.</span> cancelled
      </>
    ),
    meta: "Today, 2:00 PM",
    ago: "5h ago",
  },
  {
    id: "6",
    icon: CreditCard,
    iconClass: "bg-emerald-500/10 text-emerald-400 border-emerald-500/30",
    title: (
      <>
        Payment received from{" "}
        <span className="font-semibold text-white">Memory B.</span>
      </>
    ),
    meta: "OneMoney · $50",
    ago: "Yesterday",
  },
];

export function RecentActivity() {
  return (
    <section className="bg-[#111113] border border-white/[0.06] rounded-[14px] p-5">
      <header className="flex items-center justify-between mb-4">
        <h2 className="font-display font-semibold text-sm">Recent activity</h2>
        <button className="text-xs text-accent hover:underline">View all</button>
      </header>
      <ol className="space-y-4">
        {ACTIVITIES.map((a) => {
          const Icon = a.icon;
          return (
            <li key={a.id} className="flex items-start gap-3">
              <span
                className={`grid place-items-center w-8 h-8 rounded-lg border shrink-0 ${a.iconClass}`}
              >
                <Icon className="w-3.5 h-3.5" />
              </span>
              <div className="flex-1 min-w-0">
                <p className="text-sm text-white/80 leading-snug">{a.title}</p>
                <p
                  className="text-xs text-white/45 mt-0.5"
                  dangerouslySetInnerHTML={{ __html: a.meta }}
                />
              </div>
              <span className="text-[11px] text-white/40 shrink-0 whitespace-nowrap">
                {a.ago}
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
