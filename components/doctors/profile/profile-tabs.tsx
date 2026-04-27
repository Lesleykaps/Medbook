"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Info, Calendar, Star, MapPin } from "lucide-react";
import type { Doctor } from "@/lib/data";
import { AboutTab } from "./about-tab";
import { AvailabilityTab } from "./availability-tab";
import { ReviewsTab } from "./reviews-tab";
import { LocationTab } from "./location-tab";

type TabKey = "about" | "availability" | "reviews" | "location";

const TABS: { key: TabKey; label: string; icon: typeof Info }[] = [
  { key: "about", label: "About", icon: Info },
  { key: "availability", label: "Availability", icon: Calendar },
  { key: "reviews", label: "Reviews", icon: Star },
  { key: "location", label: "Location", icon: MapPin },
];

export function ProfileTabs({ doctor }: { doctor: Doctor }) {
  const params = useSearchParams();
  const [active, setActive] = useState<TabKey>("about");

  // Auto-open Availability when /doctors/[slug]?book=1 (from Book Now buttons)
  useEffect(() => {
    if (params.get("book")) setActive("availability");
  }, [params]);

  return (
    <div>
      <div className="sticky top-16 z-20 -mx-6 px-6 py-3 bg-[#09090B]/85 backdrop-blur-xl border-b border-white/[0.06]">
        <div role="tablist" className="flex items-center gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {TABS.map((t) => {
            const Icon = t.icon;
            const isActive = active === t.key;
            return (
              <button
                key={t.key}
                role="tab"
                aria-selected={isActive}
                onClick={() => setActive(t.key)}
                className={`relative inline-flex items-center gap-2 px-4 h-10 rounded-lg text-sm font-medium transition whitespace-nowrap ${
                  isActive
                    ? "bg-accent/10 text-accent"
                    : "text-white/60 hover:text-white hover:bg-white/[0.04]"
                }`}
              >
                <Icon className="w-4 h-4" />
                {t.label}
                {isActive && (
                  <span className="absolute -bottom-3 left-3 right-3 h-0.5 rounded-full bg-accent" />
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div className="pt-6">
        {active === "about" && <AboutTab doctor={doctor} />}
        {active === "availability" && <AvailabilityTab doctor={doctor} />}
        {active === "reviews" && <ReviewsTab doctor={doctor} />}
        {active === "location" && <LocationTab doctor={doctor} />}
      </div>
    </div>
  );
}
