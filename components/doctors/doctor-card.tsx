"use client";

import Link from "next/link";
import { MapPin, Star, Stethoscope, Video, Languages, ArrowRight } from "lucide-react";
import type { Doctor } from "@/lib/data";
import { formatFee } from "@/lib/data";

// Deterministic next-slot string from id, e.g. "Today 2:30 PM"
function nextSlot(d: Doctor): { label: string; tone: "green" | "amber" | "muted" } {
  const seed = d.id.charCodeAt(d.id.length - 1) || 0;
  const hour = (seed % 8) + 9; // 9..16
  const min = seed % 2 === 0 ? "00" : "30";
  const hr12 = ((hour + 11) % 12) + 1;
  const ampm = hour < 12 ? "AM" : "PM";
  const t = `${hr12}:${min} ${ampm}`;
  if (d.available === "today") return { label: `Today ${t}`, tone: "green" };
  if (d.available === "tomorrow") return { label: `Tomorrow ${t}`, tone: "amber" };
  return { label: `This week`, tone: "muted" };
}

const gradients = [
  "from-teal-400/40 to-cyan-500/30",
  "from-fuchsia-400/40 to-violet-500/30",
  "from-amber-400/40 to-orange-500/30",
  "from-emerald-400/40 to-teal-500/30",
  "from-rose-400/40 to-pink-500/30",
  "from-sky-400/40 to-indigo-500/30",
  "from-lime-400/40 to-green-500/30",
  "from-purple-400/40 to-fuchsia-500/30",
];

function avatarGradient(id: string) {
  const n = id.charCodeAt(id.length - 1) || 0;
  return gradients[n % gradients.length];
}

export function DoctorCard({ doctor }: { doctor: Doctor }) {
  const slot = nextSlot(doctor);
  const toneClass =
    slot.tone === "green"
      ? "text-emerald-400"
      : slot.tone === "amber"
      ? "text-amber-400"
      : "text-white/60";
  const toneDot =
    slot.tone === "green"
      ? "bg-emerald-400"
      : slot.tone === "amber"
      ? "bg-amber-400"
      : "bg-white/40";

  return (
    <article className="group bg-card border border-white/[0.06] rounded-[12px] p-5 md:p-6 hover:border-accent/30 transition-colors">
      <div className="grid grid-cols-1 md:grid-cols-[70px_1fr_auto] gap-5 md:gap-6">
        {/* Avatar */}
        <div className="flex md:block items-center gap-4">
          <div
            className={`relative w-[70px] h-[70px] rounded-full bg-gradient-to-br ${avatarGradient(
              doctor.id
            )} grid place-items-center font-display font-bold text-xl text-white shadow-[inset_0_0_0_1px_rgba(255,255,255,0.12)]`}
          >
            {doctor.avatar}
          </div>
          {/* mobile: show name beside avatar */}
          <div className="md:hidden">
            <h3 className="font-display font-semibold text-base text-white">
              {doctor.name}
            </h3>
            <p className="text-xs text-accent font-medium mt-0.5">
              {doctor.speciality}
            </p>
          </div>
        </div>

        {/* Middle: details */}
        <div className="min-w-0">
          <div className="hidden md:block">
            <h3 className="font-display font-bold text-lg text-white">
              {doctor.name}
            </h3>
            <p className="text-sm text-accent font-medium mt-0.5">
              {doctor.speciality}
            </p>
          </div>
          <p className="text-xs text-white/50 mt-1">{doctor.qualifications}</p>

          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-white/60">
            <span className="inline-flex items-center gap-1.5">
              <MapPin className="w-3 h-3" />
              {doctor.location}, {doctor.city}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
              <span className="text-white/90 font-medium">{doctor.rating}</span>
              <span className="text-white/40">({doctor.reviews} reviews)</span>
            </span>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            {doctor.types.map((t) => (
              <span
                key={t}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium bg-input border border-white/[0.06] text-white/70"
              >
                {t === "Online" ? (
                  <Video className="w-3 h-3" />
                ) : (
                  <Stethoscope className="w-3 h-3" />
                )}
                {t}
              </span>
            ))}
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium bg-input border border-white/[0.06] text-white/60">
              <Languages className="w-3 h-3" />
              {doctor.languages.join(", ")}
            </span>
          </div>
        </div>

        {/* Right: availability + actions */}
        <div className="md:w-[200px] md:border-l md:border-white/[0.06] md:pl-6 flex flex-col gap-3">
          <div className="flex md:flex-col items-start md:items-stretch justify-between gap-3">
            <div>
              <p className="text-[11px] uppercase tracking-wider text-white/40">
                Next available
              </p>
              <p className={`mt-1 inline-flex items-center gap-1.5 text-sm font-semibold ${toneClass}`}>
                <span className={`w-1.5 h-1.5 rounded-full ${toneDot}`} />
                {slot.label}
              </p>
            </div>
            <div className="md:mt-1">
              <p className="text-[11px] uppercase tracking-wider text-white/40 md:mb-1">
                Fee
              </p>
              <p className="text-sm font-semibold text-white">
                {formatFee(doctor.fee)}
              </p>
            </div>
          </div>

          <Link
            href={doctor.id === "d1" ? "/" : `/doctors/${doctor.slug}?book=1`}
            className="h-10 px-4 rounded-lg bg-accent text-black font-semibold text-sm inline-flex items-center justify-center gap-2 hover:bg-accent-hover transition shadow-[0_0_0_1px_rgba(45,212,191,0.4),0_8px_24px_-8px_rgba(45,212,191,0.6)] active:scale-[0.98]"
          >
            {doctor.id === "d1" ? "Book Appointment" : "View availability"}
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
          <Link
            href={`/doctors/${doctor.slug}`}
            className="text-xs text-center text-white/60 hover:text-white transition"
          >
            View Profile
          </Link>
        </div>
      </div>
    </article>
  );
}

export function DoctorCardSkeleton() {
  return (
    <div className="bg-card border border-white/[0.06] rounded-[12px] p-6 overflow-hidden">
      <div className="grid grid-cols-[70px_1fr_200px] gap-6">
        <div className="w-[70px] h-[70px] rounded-full skeleton" />
        <div className="space-y-3">
          <div className="h-5 w-48 rounded skeleton" />
          <div className="h-3 w-32 rounded skeleton" />
          <div className="h-3 w-64 rounded skeleton" />
          <div className="flex gap-2 pt-2">
            <div className="h-6 w-20 rounded-full skeleton" />
            <div className="h-6 w-20 rounded-full skeleton" />
          </div>
        </div>
        <div className="space-y-3 border-l border-white/[0.06] pl-6">
          <div className="h-3 w-20 rounded skeleton" />
          <div className="h-4 w-32 rounded skeleton" />
          <div className="h-10 w-full rounded-lg skeleton" />
        </div>
      </div>
    </div>
  );
}
