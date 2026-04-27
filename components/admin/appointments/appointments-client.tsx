"use client";

import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Search,
  Calendar,
  Download,
  RotateCcw,
  ChevronDown,
  Stethoscope,
  Video,
  Phone,
  Mail,
  Clock,
  MapPin,
  CreditCard,
  CalendarX,
} from "lucide-react";
import { buildAdminAppointments, type AdminAppt } from "./mock";
import { buildAdminDoctors } from "../doctors/mock";
import type { AppointmentStatus } from "@/lib/data";
import { useToast } from "@/components/doctor/toast";

const STATUS_STYLES: Record<
  AppointmentStatus,
  { label: string; class: string; dot: string }
> = {
  confirmed: { label: "Confirmed", class: "bg-emerald-500/10 text-emerald-300 border-emerald-500/30", dot: "bg-emerald-400" },
  pending:   { label: "Pending",   class: "bg-amber-500/10 text-amber-300 border-amber-500/30",       dot: "bg-amber-400" },
  cancelled: { label: "Cancelled", class: "bg-red-500/10 text-red-300 border-red-500/30",             dot: "bg-red-400" },
  completed: { label: "Completed", class: "bg-white/5 text-white/60 border-white/10",                 dot: "bg-white/40" },
};

const ALL = buildAdminAppointments();
const DOCTORS = buildAdminDoctors();

const fmtDate = (iso: string) => {
  const d = new Date(`${iso}T00:00:00`);
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
};

const initials = (name: string) =>
  name.split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase();

export function AdminAppointmentsClient() {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<"all" | AppointmentStatus>("all");
  const [doctorId, setDoctorId] = useState<string>("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);
  const { show } = useToast();

  const filtered = useMemo(() => {
    return ALL.filter((a) => {
      if (status !== "all" && a.status !== status) return false;
      if (doctorId !== "all" && a.doctorId !== doctorId) return false;
      if (from && a.date < from) return false;
      if (to && a.date > to) return false;
      if (search) {
        const q = search.toLowerCase();
        if (
          !a.patientName.toLowerCase().includes(q) &&
          !a.id.toLowerCase().includes(q)
        )
          return false;
      }
      return true;
    }).sort((a, b) =>
      a.date === b.date
        ? a.time.localeCompare(b.time)
        : b.date.localeCompare(a.date)
    );
  }, [search, status, doctorId, from, to]);

  const totals = useMemo(() => {
    const sum = filtered.reduce(
      (s, a) => (a.status === "cancelled" ? s : s + a.amount),
      0
    );
    return { count: filtered.length, sum };
  }, [filtered]);

  const reset = () => {
    setSearch("");
    setStatus("all");
    setDoctorId("all");
    setFrom("");
    setTo("");
  };

  const onExport = () => {
    show("CSV export coming soon", "info");
  };

  return (
    <div className="space-y-6 max-w-[1500px] mx-auto">
      {/* Header */}
      <div className="flex items-end justify-between gap-4 flex-wrap">
        <div>
          <h1 className="font-display text-2xl md:text-3xl font-bold tracking-tight">
            Appointments
          </h1>
          <p className="text-sm text-white/60 mt-1">
            {totals.count} bookings · ${totals.sum.toLocaleString()} gross
          </p>
        </div>
        <button
          onClick={onExport}
          className="h-10 px-4 rounded-lg bg-input border border-white/[0.06] text-sm text-white/80 hover:border-white/20 inline-flex items-center gap-2"
        >
          <Download className="w-4 h-4" />
          Export CSV
        </button>
      </div>

      <section className="bg-[#111113] border border-white/[0.06] rounded-[14px]">
        {/* Filters */}
        <div className="p-4 grid grid-cols-1 md:grid-cols-[1.4fr_1fr_1fr_1fr_auto] gap-3 border-b border-white/[0.06]">
          <div className="flex items-center gap-2 h-10 px-3 rounded-lg bg-input border border-white/[0.06] focus-within:border-accent/40">
            <Search className="w-4 h-4 text-white/40" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Patient or booking ID…"
              className="flex-1 bg-transparent outline-none text-sm placeholder:text-white/40"
            />
          </div>
          <select
            value={doctorId}
            onChange={(e) => setDoctorId(e.target.value)}
            className="h-10 px-3 rounded-lg bg-input border border-white/[0.06] text-sm cursor-pointer focus:outline-none focus:border-accent/40"
          >
            <option value="all" className="bg-card">All doctors</option>
            {DOCTORS.map((d) => (
              <option key={d.id} value={d.id} className="bg-card">
                {d.name}
              </option>
            ))}
          </select>
          <select
            value={status}
            onChange={(e) =>
              setStatus(e.target.value as "all" | AppointmentStatus)
            }
            className="h-10 px-3 rounded-lg bg-input border border-white/[0.06] text-sm cursor-pointer focus:outline-none focus:border-accent/40"
          >
            <option value="all" className="bg-card">All statuses</option>
            <option value="confirmed" className="bg-card">Confirmed</option>
            <option value="pending" className="bg-card">Pending</option>
            <option value="completed" className="bg-card">Completed</option>
            <option value="cancelled" className="bg-card">Cancelled</option>
          </select>
          <div className="flex items-center gap-2">
            <DateInput value={from} onChange={setFrom} />
            <span className="text-white/30">–</span>
            <DateInput value={to} onChange={setTo} />
          </div>
          <button
            onClick={reset}
            className="h-10 px-3 rounded-lg bg-input border border-white/[0.06] text-sm text-white/70 hover:border-white/20 inline-flex items-center gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset
          </button>
        </div>

        {/* Table */}
        <div className="hidden md:block overflow-x-auto">
          <div className="min-w-[1080px]">
            <div className="grid grid-cols-[120px_120px_1.4fr_1.2fr_110px_140px_110px_60px] gap-3 px-6 py-3 border-b border-white/[0.06] text-[11px] uppercase tracking-wider font-semibold text-white/40">
              <span>ID</span>
              <span>Date</span>
              <span>Doctor</span>
              <span>Patient</span>
              <span>Type</span>
              <span>Status</span>
              <span className="text-right">Amount</span>
              <span></span>
            </div>
            {filtered.length === 0 ? (
              <Empty />
            ) : (
              <ul className="divide-y divide-white/[0.04]">
                {filtered.map((a) => (
                  <DesktopRow
                    key={a.id}
                    a={a}
                    expanded={expanded === a.id}
                    onToggle={() =>
                      setExpanded((prev) => (prev === a.id ? null : a.id))
                    }
                  />
                ))}
              </ul>
            )}
          </div>
        </div>

        {/* Mobile cards */}
        <ul className="md:hidden p-4 space-y-3">
          {filtered.length === 0 ? (
            <Empty />
          ) : (
            filtered.map((a) => (
              <MobileCard
                key={a.id}
                a={a}
                expanded={expanded === a.id}
                onToggle={() =>
                  setExpanded((prev) => (prev === a.id ? null : a.id))
                }
              />
            ))
          )}
        </ul>
      </section>
    </div>
  );
}

// ---- desktop row ----

function DesktopRow({
  a,
  expanded,
  onToggle,
}: {
  a: AdminAppt;
  expanded: boolean;
  onToggle: () => void;
}) {
  const Icon = a.type === "Online" ? Video : Stethoscope;
  const status = STATUS_STYLES[a.status];
  return (
    <li>
      <button
        onClick={onToggle}
        className="w-full grid grid-cols-[120px_120px_1.4fr_1.2fr_110px_140px_110px_60px] gap-3 px-6 py-3.5 items-center hover:bg-white/[0.02] transition text-left"
      >
        <span className="text-xs font-mono text-white/60">{a.id}</span>
        <span className="text-sm text-white/80">
          {fmtDate(a.date)}
          <span className="block text-[11px] text-white/45 tabular-nums">
            {a.time}
          </span>
        </span>
        <span className="flex items-center gap-2.5 min-w-0">
          <span className="grid place-items-center w-8 h-8 rounded-full bg-gradient-to-br from-teal-400/50 to-cyan-500/30 font-display font-semibold text-[11px] text-white shrink-0">
            {initials(a.doctorName)}
          </span>
          <span className="min-w-0">
            <span className="block text-sm font-medium text-white truncate">
              {a.doctorName}
            </span>
            <span className="block text-[11px] text-white/45 truncate">
              {a.speciality}
            </span>
          </span>
        </span>
        <span className="flex items-center gap-2 min-w-0">
          <span className="grid place-items-center w-7 h-7 rounded-full bg-gradient-to-br from-fuchsia-400/40 to-violet-500/30 font-display font-semibold text-[10px] text-white shrink-0">
            {initials(a.patientName)}
          </span>
          <span className="text-sm text-white/85 truncate">
            {a.patientName}
          </span>
        </span>
        <span className="inline-flex items-center gap-1.5 text-xs text-white/70">
          <Icon className="w-3.5 h-3.5" />
          {a.type}
        </span>
        <span
          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border w-fit ${status.class}`}
        >
          <span className={`w-1.5 h-1.5 rounded-full ${status.dot}`} />
          {status.label}
        </span>
        <span className="text-right">
          <span className="font-display font-semibold tabular-nums text-sm">
            ${a.amount}
          </span>
          <span
            className={`block text-[10px] uppercase tracking-wider font-semibold mt-0.5 ${
              a.paid ? "text-emerald-400" : "text-amber-400"
            }`}
          >
            {a.paid ? "Paid" : "Pending"}
          </span>
        </span>
        <span className="justify-self-end">
          <ChevronDown
            className={`w-4 h-4 text-white/40 transition-transform ${
              expanded ? "rotate-180 text-accent" : ""
            }`}
          />
        </span>
      </button>
      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="overflow-hidden"
          >
            <div className="px-6 pb-5">
              <ExpandedPanel a={a} />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </li>
  );
}

// ---- mobile card ----

function MobileCard({
  a,
  expanded,
  onToggle,
}: {
  a: AdminAppt;
  expanded: boolean;
  onToggle: () => void;
}) {
  const Icon = a.type === "Online" ? Video : Stethoscope;
  const status = STATUS_STYLES[a.status];
  return (
    <li className="bg-input border border-white/[0.06] rounded-xl">
      <button onClick={onToggle} className="w-full p-4 text-left">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="font-mono text-[11px] text-white/45">{a.id}</p>
            <p className="text-sm font-semibold text-white truncate mt-0.5">
              {a.patientName}{" "}
              <span className="text-white/40 font-normal">→</span>{" "}
              <span className="text-white/80 font-medium">{a.doctorName}</span>
            </p>
            <p className="text-xs text-white/55 truncate mt-0.5">
              {a.speciality} · {a.reason}
            </p>
          </div>
          <ChevronDown
            className={`w-4 h-4 text-white/40 shrink-0 transition-transform ${
              expanded ? "rotate-180 text-accent" : ""
            }`}
          />
        </div>
        <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
          <span className="text-white/70">
            {fmtDate(a.date)} · {a.time}
          </span>
          <span className="inline-flex items-center gap-1 text-white/70">
            <Icon className="w-3 h-3" />
            {a.type}
          </span>
          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border ${status.class}`}
          >
            <span className={`w-1.5 h-1.5 rounded-full ${status.dot}`} />
            {status.label}
          </span>
          <span className="font-display font-semibold ml-auto">
            ${a.amount}
          </span>
        </div>
      </button>
      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="overflow-hidden"
          >
            <div className="border-t border-white/[0.06] p-4">
              <ExpandedPanel a={a} />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </li>
  );
}

// ---- expanded ----

function ExpandedPanel({ a }: { a: AdminAppt }) {
  return (
    <div className="bg-[#0e0e10] border border-white/[0.06] rounded-xl p-5 grid lg:grid-cols-3 gap-5">
      <Block title="Booking">
        <Line label="Reference" value={<span className="font-mono">{a.id}</span>} />
        <Line label="Date" value={`${fmtDate(a.date)} · ${a.time}`} />
        <Line
          label="Type"
          value={
            <span className="inline-flex items-center gap-1.5">
              {a.type === "Online" ? (
                <Video className="w-3.5 h-3.5" />
              ) : (
                <Stethoscope className="w-3.5 h-3.5" />
              )}
              {a.type}
            </span>
          }
        />
        <Line label="Reason" value={a.reason} />
      </Block>

      <Block title="Doctor">
        <Line label="Name" value={a.doctorName} />
        <Line label="Speciality" value={a.speciality} />
        <Line
          label="Location"
          value={
            <span className="inline-flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-accent" />
              MedBook clinic
            </span>
          }
        />
      </Block>

      <Block title="Patient & payment">
        <Line label="Patient" value={a.patientName} />
        <Line
          label="Phone"
          value={
            <a
              href={`tel:${a.patientPhone}`}
              className="inline-flex items-center gap-1.5 hover:text-accent"
            >
              <Phone className="w-3.5 h-3.5" />
              {a.patientPhone}
            </a>
          }
        />
        {a.patientEmail && (
          <Line
            label="Email"
            value={
              <a
                href={`mailto:${a.patientEmail}`}
                className="inline-flex items-center gap-1.5 hover:text-accent"
              >
                <Mail className="w-3.5 h-3.5" />
                {a.patientEmail}
              </a>
            }
          />
        )}
        <Line
          label="Payment"
          value={
            <span className="inline-flex items-center gap-1.5">
              <CreditCard className="w-3.5 h-3.5" />
              ${a.amount} · {a.method} ·{" "}
              <span
                className={
                  a.paid ? "text-emerald-400" : "text-amber-400"
                }
              >
                {a.paid ? "Paid" : "Pending"}
              </span>
            </span>
          }
        />
        <Line
          label="Duration"
          value={
            <span className="inline-flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5" />
              30 min
            </span>
          }
        />
      </Block>
    </div>
  );
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="text-[11px] uppercase tracking-wider text-white/40 mb-2 font-semibold">
        {title}
      </p>
      <ul className="space-y-2">{children}</ul>
    </div>
  );
}

function Line({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <li className="flex items-start justify-between gap-3 text-sm">
      <span className="text-white/50 shrink-0">{label}</span>
      <span className="text-white/85 text-right min-w-0 truncate">{value}</span>
    </li>
  );
}

function DateInput({
  value,
  onChange,
}: {
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div className="relative flex-1">
      <Calendar className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-white/40 pointer-events-none" />
      <input
        type="date"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full h-10 pl-8 pr-2 rounded-lg bg-input border border-white/[0.06] text-xs text-white/80 focus:outline-none focus:border-accent/40 [color-scheme:dark]"
      />
    </div>
  );
}

function Empty() {
  return (
    <div className="px-5 py-16 text-center">
      <CalendarX className="w-8 h-8 text-white/30 mx-auto" />
      <p className="mt-3 text-sm text-white/60">
        No appointments match your filters.
      </p>
    </div>
  );
}
