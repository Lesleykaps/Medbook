"use client";

import Link from "next/link";
import { MapPin, Star, ArrowRight, MessageCircle, ShieldCheck, Clock } from "lucide-react";
import type { Doctor } from "@/lib/data";
import { availabilityLabel, formatFee } from "@/lib/data";

const gradients: Record<string, string> = {
  d1: "from-teal-400/60 to-cyan-500/40",
  d2: "from-fuchsia-400/60 to-violet-500/40",
  d3: "from-amber-400/60 to-orange-500/40",
  d4: "from-emerald-400/60 to-teal-500/40",
  d5: "from-rose-400/60 to-pink-500/40",
  d6: "from-sky-400/60 to-indigo-500/40",
  d7: "from-lime-400/60 to-green-500/40",
  d8: "from-purple-400/60 to-fuchsia-500/40",
};

export function ProfileHeader({ doctor }: { doctor: Doctor }) {
  const gradient = gradients[doctor.id] ?? "from-teal-400/60 to-cyan-500/40";
  const availTone =
    doctor.available === "today"
      ? "bg-emerald-500/15 border-emerald-400/40 text-emerald-300"
      : doctor.available === "tomorrow"
      ? "bg-amber-500/15 border-amber-400/40 text-amber-300"
      : "bg-white/5 border-white/15 text-white/70";

  return (
    <div className="relative bg-card border border-white/[0.06] rounded-[16px] p-6 md:p-8 overflow-hidden">
      <div className="absolute -top-32 -right-20 w-[420px] h-[420px] bg-accent/10 blur-[120px] rounded-full pointer-events-none" />

      <div className="relative grid md:grid-cols-[100px_1fr_auto] gap-6 md:gap-8">
        {/* Avatar */}
        <div
          className={`w-[100px] h-[100px] rounded-full bg-gradient-to-br ${gradient} grid place-items-center font-display font-bold text-3xl text-white shadow-[inset_0_0_0_1px_rgba(255,255,255,0.15)]`}
        >
          {doctor.avatar}
        </div>

        {/* Details */}
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="font-display font-bold text-[28px] md:text-[32px] tracking-tight leading-tight text-white">
              {doctor.name}
            </h1>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-accent/10 border border-accent/30 text-[11px] font-medium text-accent">
              <ShieldCheck className="w-3 h-3" />
              Verified
            </span>
          </div>
          <p className="mt-1 text-base font-medium text-accent">
            {doctor.speciality}
          </p>
          <p className="mt-0.5 text-sm text-white/50">{doctor.qualifications}</p>

          <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
            <span className="inline-flex items-center gap-1.5 text-white/70">
              <MapPin className="w-4 h-4 text-white/40" />
              {doctor.location}, {doctor.city}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Star className="w-4 h-4 fill-amber-400 text-amber-400" />
              <span className="text-white font-semibold">{doctor.rating}</span>
              <span className="text-white/40">({doctor.reviews} reviews)</span>
            </span>
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[12px] font-medium ${availTone}`}
            >
              <Clock className="w-3 h-3" />
              {availabilityLabel(doctor.available)}
            </span>
          </div>
        </div>

        {/* CTAs */}
        <div className="md:w-[260px] md:border-l md:border-white/[0.06] md:pl-8 flex flex-col justify-center gap-3">
          <div className="flex items-baseline gap-2">
            <span className="text-xs uppercase tracking-wider text-white/40">
              Consultation
            </span>
            <span className="ml-auto font-display text-2xl font-bold text-white">
              {formatFee(doctor.fee)}
            </span>
          </div>
          <Link
            href={`/doctors/${doctor.slug}?book=1`}
            className="h-11 px-5 rounded-xl bg-accent text-black font-semibold text-sm inline-flex items-center justify-center gap-2 hover:bg-accent-hover transition shadow-[0_0_0_1px_rgba(45,212,191,0.4),0_12px_32px_-8px_rgba(45,212,191,0.7)] active:scale-[0.98]"
          >
            View availability
            <ArrowRight className="w-4 h-4" />
          </Link>
          <a
            href={`https://wa.me/263780000000?text=Hi%2C%20I%27d%20like%20to%20book%20an%20appointment%20with%20${encodeURIComponent(
              doctor.name
            )}`}
            target="_blank"
            rel="noreferrer"
            className="h-11 px-5 rounded-xl border border-emerald-500/40 text-emerald-300 font-semibold text-sm inline-flex items-center justify-center gap-2 hover:bg-emerald-500/10 transition"
          >
            <MessageCircle className="w-4 h-4" />
            WhatsApp
          </a>
        </div>
      </div>
    </div>
  );
}
