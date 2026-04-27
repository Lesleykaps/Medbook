"use client";

import { useMemo, useState } from "react";
import {
  Search,
  Calendar,
  ChevronDown,
  ChevronRight,
  Stethoscope,
  Video,
  Phone,
  Mail,
  CheckCircle2,
  XCircle,
  Clock,
  RotateCcw,
  Save,
  CalendarX,
} from "lucide-react";
import { generateAppointments, type DoctorAppt } from "./mock";
import type { AppointmentStatus } from "@/lib/data";
import { useToast } from "../toast";

type Tab = "upcoming" | "past" | "cancelled";

const STATUS_STYLES: Record<
  AppointmentStatus,
  { label: string; class: string; dot: string }
> = {
  confirmed: {
    label: "Confirmed",
    class: "bg-emerald-500/10 text-emerald-300 border-emerald-500/30",
    dot: "bg-emerald-400",
  },
  pending: {
    label: "Pending",
    class: "bg-amber-500/10 text-amber-300 border-amber-500/30",
    dot: "bg-amber-400",
  },
  cancelled: {
    label: "Cancelled",
    class: "bg-red-500/10 text-red-300 border-red-500/30",
    dot: "bg-red-400",
  },
  completed: {
    label: "Completed",
    class: "bg-white/5 text-white/60 border-white/10",
    dot: "bg-white/40",
  },
};

const ALL = generateAppointments();

const initials = (name: string) =>
  name.split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase();

const fmtDate = (iso: string) => {
  const d = new Date(`${iso}T00:00:00`);
  return d.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
};

export function AppointmentsClient() {
  const [tab, setTab] = useState<Tab>("upcoming");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<"all" | AppointmentStatus>("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [appts, setAppts] = useState<DoctorAppt[]>(ALL);
  const { show } = useToast();

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const counts = useMemo(() => {
    const todayMs = today.getTime();
    let up = 0, pa = 0, ca = 0;
    for (const a of appts) {
      if (a.status === "cancelled") ca++;
      else if (new Date(`${a.date}T00:00:00`).getTime() >= todayMs) up++;
      else pa++;
    }
    return { upcoming: up, past: pa, cancelled: ca };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appts]);

  const filtered = useMemo(() => {
    const todayMs = today.getTime();
    return appts
      .filter((a) => {
        const d = new Date(`${a.date}T00:00:00`).getTime();
        if (tab === "cancelled") return a.status === "cancelled";
        if (tab === "upcoming")
          return a.status !== "cancelled" && d >= todayMs;
        return a.status !== "cancelled" && d < todayMs;
      })
      .filter((a) =>
        search
          ? a.patientName.toLowerCase().includes(search.toLowerCase())
          : true
      )
      .filter((a) => (status === "all" ? true : a.status === status))
      .filter((a) => {
        if (from && a.date < from) return false;
        if (to && a.date > to) return false;
        return true;
      })
      .sort((a, b) =>
        tab === "past"
          ? b.date.localeCompare(a.date)
          : a.date.localeCompare(b.date)
      );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appts, tab, search, status, from, to]);

  const updateStatus = (id: string, next: AppointmentStatus, label: string) => {
    setAppts((prev) =>
      prev.map((a) => (a.id === id ? { ...a, status: next } : a))
    );
    show(label);
  };

  const reset = () => {
    setSearch("");
    setStatus("all");
    setFrom("");
    setTo("");
  };

  return (
    <div className="space-y-6 max-w-[1400px] mx-auto">
      {/* Title */}
      <div>
        <h1 className="font-display text-2xl md:text-3xl font-bold tracking-tight">
          Appointments
        </h1>
        <p className="text-sm text-white/60 mt-1">
          Manage upcoming visits, past consultations and cancellations.
        </p>
      </div>

      {/* Tabs */}
      <div className="bg-[#111113] border border-white/[0.06] rounded-[14px]">
        <div className="border-b border-white/[0.06] px-2">
          <div role="tablist" className="flex items-center gap-1 overflow-x-auto">
            {(
              [
                { id: "upcoming", label: "Upcoming", count: counts.upcoming },
                { id: "past", label: "Past", count: counts.past },
                { id: "cancelled", label: "Cancelled", count: counts.cancelled },
              ] as { id: Tab; label: string; count: number }[]
            ).map((t) => {
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setTab(t.id);
                    setExpanded(null);
                  }}
                  className={`relative inline-flex items-center gap-2 px-4 h-12 text-sm font-medium transition whitespace-nowrap ${
                    active ? "text-accent" : "text-white/60 hover:text-white"
                  }`}
                >
                  {t.label}
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[11px] font-semibold ${
                      active
                        ? "bg-accent/15 text-accent"
                        : "bg-input text-white/60"
                    }`}
                  >
                    {t.count}
                  </span>
                  {active && (
                    <span className="absolute left-3 right-3 -bottom-px h-0.5 rounded-full bg-accent" />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Filters */}
        <div className="p-4 grid grid-cols-1 md:grid-cols-[1.4fr_1fr_1fr_auto] gap-3 border-b border-white/[0.06]">
          <div className="flex items-center gap-2 h-10 px-3 rounded-lg bg-input border border-white/[0.06] focus-within:border-accent/40">
            <Search className="w-4 h-4 text-white/40" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search patient name…"
              className="flex-1 bg-transparent outline-none text-sm placeholder:text-white/40"
            />
          </div>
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
            <DateInput value={from} onChange={setFrom} placeholder="From" />
            <span className="text-white/30">–</span>
            <DateInput value={to} onChange={setTo} placeholder="To" />
          </div>
          <button
            onClick={reset}
            className="h-10 px-3 rounded-lg bg-input border border-white/[0.06] text-sm text-white/70 hover:border-white/20 inline-flex items-center gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset
          </button>
        </div>

        {/* Table (desktop) */}
        <div className="hidden md:block">
          <div className="grid grid-cols-[110px_90px_1.4fr_110px_1.6fr_120px_60px] gap-3 px-5 py-3 border-b border-white/[0.06] text-[11px] uppercase tracking-wider font-semibold text-white/40">
            <span>Date</span>
            <span>Time</span>
            <span>Patient</span>
            <span>Type</span>
            <span>Reason</span>
            <span>Status</span>
            <span></span>
          </div>
          {filtered.length === 0 ? (
            <Empty />
          ) : (
            <ul className="divide-y divide-white/[0.04]">
              {filtered.map((a) => (
                <DesktopRow
                  key={a.id}
                  appt={a}
                  expanded={expanded === a.id}
                  onToggle={() =>
                    setExpanded((prev) => (prev === a.id ? null : a.id))
                  }
                  onStatus={updateStatus}
                />
              ))}
            </ul>
          )}
        </div>

        {/* Cards (mobile) */}
        <div className="md:hidden p-4 space-y-3">
          {filtered.length === 0 ? (
            <Empty />
          ) : (
            filtered.map((a) => (
              <MobileCard
                key={a.id}
                appt={a}
                expanded={expanded === a.id}
                onToggle={() =>
                  setExpanded((prev) => (prev === a.id ? null : a.id))
                }
                onStatus={updateStatus}
              />
            ))
          )}
        </div>
      </div>
    </div>
  );
}

function DateInput({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
}) {
  return (
    <div className="relative flex-1">
      <Calendar className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-white/40 pointer-events-none" />
      <input
        type="date"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full h-10 pl-8 pr-2 rounded-lg bg-input border border-white/[0.06] text-xs text-white/80 focus:outline-none focus:border-accent/40 [color-scheme:dark]"
      />
    </div>
  );
}

function DesktopRow({
  appt,
  expanded,
  onToggle,
  onStatus,
}: {
  appt: DoctorAppt;
  expanded: boolean;
  onToggle: () => void;
  onStatus: (id: string, next: AppointmentStatus, label: string) => void;
}) {
  const Icon = appt.type === "Online" ? Video : Stethoscope;
  const status = STATUS_STYLES[appt.status];
  return (
    <li>
      <button
        onClick={onToggle}
        className="w-full grid grid-cols-[110px_90px_1.4fr_110px_1.6fr_120px_60px] gap-3 px-5 py-3.5 items-center hover:bg-white/[0.02] transition text-left"
      >
        <span className="text-sm text-white/80">{fmtDate(appt.date)}</span>
        <span className="text-sm text-white/80 tabular-nums">{appt.time}</span>
        <span className="flex items-center gap-2.5 min-w-0">
          <span className="grid place-items-center w-8 h-8 rounded-full bg-gradient-to-br from-fuchsia-400/40 to-violet-500/30 font-display font-semibold text-[11px] text-white shrink-0">
            {initials(appt.patientName)}
          </span>
          <span className="text-sm font-medium text-white truncate">
            {appt.patientName}
          </span>
        </span>
        <span className="inline-flex items-center gap-1.5 text-xs text-white/70">
          <Icon className="w-3.5 h-3.5" />
          {appt.type}
        </span>
        <span className="text-sm text-white/70 truncate">{appt.reason}</span>
        <span
          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border w-fit ${status.class}`}
        >
          <span className={`w-1.5 h-1.5 rounded-full ${status.dot}`} />
          {status.label}
        </span>
        <span className="justify-self-end">
          <ChevronDown
            className={`w-4 h-4 text-white/40 transition-transform ${
              expanded ? "rotate-180 text-accent" : ""
            }`}
          />
        </span>
      </button>
      {expanded && (
        <div className="px-5 pb-5">
          <ExpandedPanel appt={appt} onStatus={onStatus} />
        </div>
      )}
    </li>
  );
}

function MobileCard({
  appt,
  expanded,
  onToggle,
  onStatus,
}: {
  appt: DoctorAppt;
  expanded: boolean;
  onToggle: () => void;
  onStatus: (id: string, next: AppointmentStatus, label: string) => void;
}) {
  const Icon = appt.type === "Online" ? Video : Stethoscope;
  const status = STATUS_STYLES[appt.status];
  return (
    <div className="bg-input border border-white/[0.06] rounded-xl">
      <button
        onClick={onToggle}
        className="w-full p-4 flex items-start gap-3 text-left"
      >
        <span className="grid place-items-center w-10 h-10 rounded-full bg-gradient-to-br from-fuchsia-400/40 to-violet-500/30 font-display font-semibold text-xs text-white shrink-0">
          {initials(appt.patientName)}
        </span>
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-semibold text-white truncate">
              {appt.patientName}
            </p>
            <ChevronRight
              className={`w-4 h-4 text-white/40 transition-transform ${
                expanded ? "rotate-90 text-accent" : ""
              }`}
            />
          </div>
          <p className="text-xs text-white/60 truncate mt-0.5">{appt.reason}</p>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-white/60">
            <span>{fmtDate(appt.date)}</span>
            <span className="tabular-nums">{appt.time}</span>
            <span className="inline-flex items-center gap-1">
              <Icon className="w-3 h-3" />
              {appt.type}
            </span>
          </div>
          <span
            className={`mt-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border ${status.class}`}
          >
            <span className={`w-1.5 h-1.5 rounded-full ${status.dot}`} />
            {status.label}
          </span>
        </div>
      </button>
      {expanded && (
        <div className="border-t border-white/[0.06] p-4">
          <ExpandedPanel appt={appt} onStatus={onStatus} />
        </div>
      )}
    </div>
  );
}

function ExpandedPanel({
  appt,
  onStatus,
}: {
  appt: DoctorAppt;
  onStatus: (id: string, next: AppointmentStatus, label: string) => void;
}) {
  return (
    <div className="bg-[#0e0e10] border border-white/[0.06] rounded-xl p-5 grid lg:grid-cols-[1fr_1.2fr] gap-5">
      {/* Contact */}
      <div className="space-y-4">
        <div>
          <p className="text-[11px] uppercase tracking-wider text-white/40 mb-2 font-semibold">
            Patient contact
          </p>
          <ul className="space-y-2 text-sm">
            <li className="flex items-center gap-2.5 text-white/85">
              <Phone className="w-4 h-4 text-accent" />
              <a href={`tel:${appt.patientPhone}`} className="hover:text-accent">
                {appt.patientPhone}
              </a>
            </li>
            {appt.patientEmail && (
              <li className="flex items-center gap-2.5 text-white/85">
                <Mail className="w-4 h-4 text-accent" />
                <a
                  href={`mailto:${appt.patientEmail}`}
                  className="hover:text-accent"
                >
                  {appt.patientEmail}
                </a>
              </li>
            )}
            <li className="flex items-center gap-2.5 text-white/60">
              <Clock className="w-4 h-4" />
              30 min · ${appt.amount}
            </li>
          </ul>
        </div>
      </div>

      {/* Notes + actions */}
      <div className="space-y-4">
        <div>
          <p className="text-[11px] uppercase tracking-wider text-white/40 mb-2 font-semibold">
            Consultation notes
          </p>
          <textarea
            defaultValue=""
            placeholder="Add private notes for this appointment…"
            rows={4}
            className="w-full rounded-xl bg-input border border-white/[0.06] px-3.5 py-3 text-sm placeholder:text-white/40 focus:outline-none focus:border-accent/40 focus:ring-2 focus:ring-accent/20 resize-none"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          {appt.status !== "completed" && appt.status !== "cancelled" && (
            <>
              {appt.status === "pending" && (
                <ActionButton
                  tone="teal"
                  icon={<CheckCircle2 className="w-3.5 h-3.5" />}
                  onClick={() =>
                    onStatus(appt.id, "confirmed", "Appointment confirmed")
                  }
                >
                  Confirm
                </ActionButton>
              )}
              <ActionButton
                tone="ghost"
                icon={<Calendar className="w-3.5 h-3.5" />}
                onClick={() =>
                  onStatus(appt.id, "pending", "Reschedule request sent")
                }
              >
                Reschedule
              </ActionButton>
              <ActionButton
                tone="ghost"
                icon={<CheckCircle2 className="w-3.5 h-3.5" />}
                onClick={() =>
                  onStatus(appt.id, "completed", "Appointment marked complete")
                }
              >
                Complete
              </ActionButton>
              <ActionButton
                tone="danger"
                icon={<XCircle className="w-3.5 h-3.5" />}
                onClick={() =>
                  onStatus(appt.id, "cancelled", "Appointment cancelled")
                }
              >
                Cancel
              </ActionButton>
            </>
          )}
          <ActionButton
            tone="ghost"
            icon={<Save className="w-3.5 h-3.5" />}
            onClick={() => undefined}
          >
            Save notes
          </ActionButton>
        </div>
      </div>
    </div>
  );
}

function ActionButton({
  tone,
  icon,
  children,
  onClick,
}: {
  tone: "teal" | "danger" | "ghost";
  icon: React.ReactNode;
  children: React.ReactNode;
  onClick: () => void;
}) {
  const cls =
    tone === "teal"
      ? "bg-accent text-black hover:bg-accent-hover"
      : tone === "danger"
      ? "bg-red-500/10 border border-red-500/30 text-red-300 hover:bg-red-500/20"
      : "bg-input border border-white/[0.06] text-white/80 hover:border-white/20";
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-xs font-semibold transition ${cls}`}
    >
      {icon}
      {children}
    </button>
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
