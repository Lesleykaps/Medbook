"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { CalendarPlus, MessageCircle, ArrowRight } from "lucide-react";
import type { Doctor, AppointmentType } from "@/lib/data";
import { Confetti } from "./confetti";

export function BookingStepConfirmation({
  doctor,
  date,
  slot,
  type,
  amount,
  patientName,
  paymentLabel,
  reference,
  onDone,
}: {
  doctor: Doctor;
  date: Date;
  slot: string;
  type: AppointmentType;
  amount: number;
  patientName: string;
  paymentLabel: string;
  reference: string;
  onDone: () => void;
}) {
  const [confettiPlay, setConfettiPlay] = useState(false);

  useEffect(() => {
    // Trigger after mount so the check has started drawing
    const t = setTimeout(() => setConfettiPlay(true), 300);
    return () => clearTimeout(t);
  }, []);

  const startDate = parseSlot(date, slot);
  const endDate = new Date(startDate.getTime() + 30 * 60 * 1000);

  const dateLabel = date.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });

  const downloadIcs = () => {
    const ics = buildIcs({
      title: `${doctor.name} — ${doctor.speciality}`,
      description: `MedBook Zimbabwe appointment.\\nReference: ${reference}\\nType: ${type}\\nPatient: ${patientName}`,
      location: `${doctor.location}, ${doctor.city}`,
      start: startDate,
      end: endDate,
      uid: `${reference}@medbook.zw`,
    });
    const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${reference}.ics`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="relative flex-1 overflow-y-auto">
      <Confetti play={confettiPlay} durationMs={2000} />

      <div className="px-6 pt-10 pb-6 flex flex-col items-center text-center">
        {/* Animated check */}
        <div className="relative">
          <motion.div
            initial={{ scale: 0.6, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ type: "spring", stiffness: 220, damping: 18 }}
            className="absolute inset-0 rounded-full bg-accent/30 blur-2xl scale-150"
          />
          <motion.svg
            width="96"
            height="96"
            viewBox="0 0 96 96"
            initial={{ scale: 0.6, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ type: "spring", stiffness: 220, damping: 18 }}
            className="relative"
          >
            <motion.circle
              cx="48"
              cy="48"
              r="44"
              fill="none"
              stroke="rgba(45,212,191,0.35)"
              strokeWidth="3"
              initial={{ pathLength: 0 }}
              animate={{ pathLength: 1 }}
              transition={{ duration: 0.6, ease: "easeOut" }}
            />
            <circle cx="48" cy="48" r="40" fill="rgba(45,212,191,0.12)" />
            <motion.path
              d="M30 50 L43 63 L66 36"
              fill="none"
              stroke="#2DD4BF"
              strokeWidth="6"
              strokeLinecap="round"
              strokeLinejoin="round"
              initial={{ pathLength: 0 }}
              animate={{ pathLength: 1 }}
              transition={{ duration: 0.6, delay: 0.35, ease: [0.16, 0.84, 0.34, 1] }}
              style={{
                filter: "drop-shadow(0 0 8px rgba(45,212,191,0.6))",
              }}
            />
          </motion.svg>
        </div>

        <motion.h3
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.5 }}
          className="mt-6 font-display text-2xl font-bold tracking-tight"
        >
          Appointment Confirmed!
        </motion.h3>
        <motion.p
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.65 }}
          className="mt-1 text-sm text-white/60"
        >
          Reference{" "}
          <span className="font-mono font-semibold text-accent">
            #{reference}
          </span>
        </motion.p>
      </div>

      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.75 }}
        className="px-6 space-y-4"
      >
        {/* Summary */}
        <div className="bg-input border border-white/[0.06] rounded-xl p-5 text-left space-y-3">
          <Row label="Doctor" value={doctor.name} sub={doctor.speciality} />
          <Divider />
          <Row label="Date" value={dateLabel} sub={slot} />
          <Divider />
          <Row label="Type" value={type} sub={`${doctor.location}, ${doctor.city}`} />
          <Divider />
          <Row label="Patient" value={patientName} />
          <Divider />
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs text-white/50">Payment</p>
              <p className="text-sm font-medium text-white">{paymentLabel}</p>
            </div>
            <p className="font-display font-bold text-lg">${amount}</p>
          </div>
        </div>

        {/* WhatsApp note */}
        <div className="flex items-start gap-3 p-4 rounded-xl bg-emerald-500/[0.07] border border-emerald-500/30">
          <MessageCircle className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
          <p className="text-sm text-emerald-100/90 leading-relaxed">
            We&apos;ll send a <span className="font-semibold">WhatsApp reminder</span> 24
            hours before your appointment.
          </p>
        </div>
      </motion.div>

      {/* Actions */}
      <motion.footer
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.9 }}
        className="sticky bottom-0 mt-6 p-4 border-t border-white/[0.06] bg-card flex items-center gap-3"
      >
        <button
          type="button"
          onClick={downloadIcs}
          className="flex-1 h-12 rounded-xl bg-input border border-white/[0.06] text-sm font-semibold text-white/90 hover:border-accent/40 hover:text-accent inline-flex items-center justify-center gap-2 transition"
        >
          <CalendarPlus className="w-4 h-4" />
          Add to Calendar
        </button>
        <button
          type="button"
          onClick={onDone}
          className="flex-1 h-12 rounded-xl bg-accent text-black font-semibold text-sm inline-flex items-center justify-center gap-2 hover:bg-accent-hover transition shadow-[0_0_0_1px_rgba(45,212,191,0.4),0_12px_32px_-8px_rgba(45,212,191,0.7)] active:scale-[0.98]"
        >
          Done
          <ArrowRight className="w-4 h-4" />
        </button>
      </motion.footer>
    </div>
  );
}

// ---- helpers ----

function Row({
  label,
  value,
  sub,
}: {
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-3">
      <span className="text-xs text-white/50">{label}</span>
      <div className="text-right">
        <p className="text-sm font-medium text-white">{value}</p>
        {sub && <p className="text-xs text-white/50 mt-0.5">{sub}</p>}
      </div>
    </div>
  );
}

function Divider() {
  return <div className="border-t border-white/[0.04]" />;
}

function parseSlot(date: Date, slot: string): Date {
  const m = slot.match(/(\d+):(\d+)\s*(AM|PM)/i);
  const out = new Date(date);
  if (!m) return out;
  let hh = Number(m[1]);
  const mm = Number(m[2]);
  const ap = m[3]!.toUpperCase();
  if (ap === "PM" && hh !== 12) hh += 12;
  if (ap === "AM" && hh === 12) hh = 0;
  out.setHours(hh, mm, 0, 0);
  return out;
}

function pad(n: number) {
  return n < 10 ? `0${n}` : String(n);
}
function toIcsDate(d: Date) {
  return (
    `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T` +
    `${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`
  );
}
function buildIcs({
  title,
  description,
  location,
  start,
  end,
  uid,
}: {
  title: string;
  description: string;
  location: string;
  start: Date;
  end: Date;
  uid: string;
}) {
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//MedBook Zimbabwe//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${uid}`,
    `DTSTAMP:${toIcsDate(new Date())}`,
    `DTSTART:${toIcsDate(start)}`,
    `DTEND:${toIcsDate(end)}`,
    `SUMMARY:${title}`,
    `DESCRIPTION:${description}`,
    `LOCATION:${location}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
}
