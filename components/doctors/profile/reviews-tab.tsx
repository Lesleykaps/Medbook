import { Star, ThumbsUp } from "lucide-react";
import type { Doctor } from "@/lib/data";

const mockReviewers = [
  {
    name: "Tendai M.",
    initials: "TM",
    when: "2 weeks ago",
    quote:
      "Excellent consultation. Took time to listen and explained everything clearly. Booking on MedBook was effortless.",
    helpful: 12,
    verified: true,
  },
  {
    name: "Chipo K.",
    initials: "CK",
    when: "1 month ago",
    quote:
      "Very professional and caring. The clinic was clean and modern. Highly recommend.",
    helpful: 8,
    verified: true,
  },
  {
    name: "Brian N.",
    initials: "BN",
    when: "2 months ago",
    quote:
      "Got a same-day appointment via the app. Doctor was thorough and the prescription worked perfectly.",
    helpful: 21,
    verified: true,
  },
];

const reviewerGradients = [
  "from-fuchsia-400/50 to-violet-500/30",
  "from-amber-400/50 to-orange-500/30",
  "from-sky-400/50 to-indigo-500/30",
];

// Deterministic distribution that averages near doctor.rating
function distributionFor(rating: number, total: number) {
  // weights for 5..1 stars based on rating
  const five = Math.round(total * (0.55 + (rating - 4.5) * 0.6));
  const four = Math.round(total * (0.25 - (rating - 4.5) * 0.2));
  const three = Math.round(total * 0.1);
  const two = Math.round(total * 0.05);
  const one = Math.max(0, total - five - four - three - two);
  return [five, four, three, two, one];
}

export function ReviewsTab({ doctor }: { doctor: Doctor }) {
  const dist = distributionFor(doctor.rating, doctor.reviews);
  const max = Math.max(...dist, 1);

  return (
    <div className="grid lg:grid-cols-[320px_1fr] gap-6">
      {/* Average + bar chart */}
      <aside className="bg-card border border-white/[0.06] rounded-[12px] p-6 h-fit">
        <div className="text-center pb-5 border-b border-white/[0.06]">
          <div className="font-display text-5xl font-bold tracking-tight">
            {doctor.rating.toFixed(1)}
          </div>
          <div className="mt-2 flex items-center justify-center gap-0.5">
            {[1, 2, 3, 4, 5].map((i) => (
              <Star
                key={i}
                className={`w-4 h-4 ${
                  i <= Math.round(doctor.rating)
                    ? "fill-amber-400 text-amber-400"
                    : "text-white/15"
                }`}
              />
            ))}
          </div>
          <p className="mt-2 text-xs text-white/50">
            Based on {doctor.reviews} reviews
          </p>
        </div>

        <ul className="mt-5 space-y-2.5">
          {dist.map((count, i) => {
            const stars = 5 - i;
            const pct = (count / max) * 100;
            return (
              <li key={stars} className="flex items-center gap-3 text-xs">
                <span className="w-6 text-white/60 inline-flex items-center gap-0.5">
                  {stars}
                  <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                </span>
                <div className="flex-1 h-1.5 rounded-full bg-input overflow-hidden">
                  <div
                    className="h-full rounded-full bg-amber-400 transition-all"
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <span className="w-10 text-right text-white/50 tabular-nums">
                  {count}
                </span>
              </li>
            );
          })}
        </ul>
      </aside>

      {/* Reviews list */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display font-semibold text-base">
            Patient reviews
          </h2>
          <span className="text-xs text-white/50">Showing 3 of {doctor.reviews}</span>
        </div>

        {mockReviewers.map((r, i) => (
          <article
            key={r.name}
            className="bg-card border border-white/[0.06] rounded-[12px] p-6"
          >
            <header className="flex items-start gap-3">
              <div
                className={`w-10 h-10 rounded-full bg-gradient-to-br ${reviewerGradients[i % reviewerGradients.length]} grid place-items-center font-display font-semibold text-sm text-white shadow-[inset_0_0_0_1px_rgba(255,255,255,0.12)]`}
              >
                {r.initials}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <p className="text-sm font-medium text-white">{r.name}</p>
                  {r.verified && (
                    <span className="text-[10px] uppercase tracking-wider text-accent">
                      Verified visit
                    </span>
                  )}
                </div>
                <div className="mt-1 flex items-center gap-2">
                  <div className="flex items-center gap-0.5">
                    {[1, 2, 3, 4, 5].map((s) => (
                      <Star
                        key={s}
                        className="w-3 h-3 fill-amber-400 text-amber-400"
                      />
                    ))}
                  </div>
                  <span className="text-[11px] text-white/40">· {r.when}</span>
                </div>
              </div>
            </header>
            <p className="mt-4 text-sm text-white/80 leading-relaxed">
              &ldquo;{r.quote}&rdquo;
            </p>
            <button className="mt-4 inline-flex items-center gap-1.5 text-xs text-white/50 hover:text-accent transition">
              <ThumbsUp className="w-3.5 h-3.5" />
              Helpful ({r.helpful})
            </button>
          </article>
        ))}
      </div>
    </div>
  );
}
