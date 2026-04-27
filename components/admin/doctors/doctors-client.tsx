"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Search,
  Star,
  Plus,
  MoreHorizontal,
  Eye,
  CheckCircle2,
  Ban,
  Pencil,
  Trash2,
  X,
  RotateCcw,
} from "lucide-react";
import { specialities } from "@/lib/data";
import { buildAdminDoctors, type AdminDoctor, type AdminStatus } from "./mock";
import { useToast } from "@/components/doctor/toast";

const STATUS_STYLES: Record<
  AdminStatus,
  { label: string; class: string; dot: string }
> = {
  active: {
    label: "Active",
    class: "bg-emerald-500/10 text-emerald-300 border-emerald-500/30",
    dot: "bg-emerald-400",
  },
  pending: {
    label: "Pending",
    class: "bg-amber-500/10 text-amber-300 border-amber-500/30",
    dot: "bg-amber-400",
  },
  suspended: {
    label: "Suspended",
    class: "bg-red-500/10 text-red-300 border-red-500/30",
    dot: "bg-red-400",
  },
};

const ALL = buildAdminDoctors();

export function DoctorsClient() {
  const [doctors, setDoctors] = useState<AdminDoctor[]>(ALL);
  const [search, setSearch] = useState("");
  const [speciality, setSpeciality] = useState<string>("all");
  const [status, setStatus] = useState<"all" | AdminStatus>("all");
  const [openMenuFor, setOpenMenuFor] = useState<string | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const { show } = useToast();

  const counts = useMemo(() => {
    let active = 0, pending = 0, suspended = 0;
    doctors.forEach((d) => {
      if (d.status === "active") active++;
      else if (d.status === "pending") pending++;
      else suspended++;
    });
    return { active, pending, suspended, total: doctors.length };
  }, [doctors]);

  const filtered = useMemo(() => {
    return doctors
      .filter((d) =>
        search ? d.name.toLowerCase().includes(search.toLowerCase()) : true
      )
      .filter((d) =>
        speciality === "all" ? true : d.specialityId === speciality
      )
      .filter((d) => (status === "all" ? true : d.status === status));
  }, [doctors, search, speciality, status]);

  const reset = () => {
    setSearch("");
    setSpeciality("all");
    setStatus("all");
  };

  const updateStatus = (id: string, next: AdminStatus, msg: string) => {
    setDoctors((prev) =>
      prev.map((d) => (d.id === id ? { ...d, status: next } : d))
    );
    setOpenMenuFor(null);
    show(msg);
  };

  const remove = (id: string) => {
    setDoctors((prev) => prev.filter((d) => d.id !== id));
    setOpenMenuFor(null);
    show("Doctor removed", "info");
  };

  const addDoctor = (d: AdminDoctor) => {
    setDoctors((prev) => [d, ...prev]);
    setShowAdd(false);
    show("Doctor added — pending verification");
  };

  return (
    <div className="space-y-6 max-w-[1500px] mx-auto">
      {/* Header */}
      <div className="flex items-end justify-between gap-4 flex-wrap">
        <div>
          <h1 className="font-display text-2xl md:text-3xl font-bold tracking-tight">
            Doctors
          </h1>
          <p className="text-sm text-white/60 mt-1">
            {counts.total} on platform · {counts.active} active ·{" "}
            {counts.pending} pending · {counts.suspended} suspended
          </p>
        </div>
        <button
          onClick={() => setShowAdd(true)}
          className="h-10 px-4 rounded-lg bg-accent text-black font-semibold text-sm inline-flex items-center gap-2 hover:bg-accent-hover transition shadow-[0_0_0_1px_rgba(45,212,191,0.4),0_8px_24px_-8px_rgba(45,212,191,0.6)]"
        >
          <Plus className="w-4 h-4" />
          Add Doctor
        </button>
      </div>

      <section className="bg-[#111113] border border-white/[0.06] rounded-[14px]">
        {/* Filters */}
        <div className="p-4 grid grid-cols-1 md:grid-cols-[1.6fr_1fr_1fr_auto] gap-3 border-b border-white/[0.06]">
          <div className="flex items-center gap-2 h-10 px-3 rounded-lg bg-input border border-white/[0.06] focus-within:border-accent/40">
            <Search className="w-4 h-4 text-white/40" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name…"
              className="flex-1 bg-transparent outline-none text-sm placeholder:text-white/40"
            />
          </div>
          <select
            value={speciality}
            onChange={(e) => setSpeciality(e.target.value)}
            className="h-10 px-3 rounded-lg bg-input border border-white/[0.06] text-sm cursor-pointer focus:outline-none focus:border-accent/40"
          >
            <option value="all" className="bg-card">All specialities</option>
            {specialities.map((s) => (
              <option key={s.id} value={s.id} className="bg-card">
                {s.name}
              </option>
            ))}
          </select>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as "all" | AdminStatus)}
            className="h-10 px-3 rounded-lg bg-input border border-white/[0.06] text-sm cursor-pointer focus:outline-none focus:border-accent/40"
          >
            <option value="all" className="bg-card">All statuses</option>
            <option value="active" className="bg-card">Active</option>
            <option value="pending" className="bg-card">Pending</option>
            <option value="suspended" className="bg-card">Suspended</option>
          </select>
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
          <div className="min-w-[1100px]">
            <div className="grid grid-cols-[1.6fr_1.1fr_1.2fr_110px_110px_140px_60px] gap-3 px-6 py-3 border-b border-white/[0.06] text-[11px] uppercase tracking-wider font-semibold text-white/40">
              <span>Name</span>
              <span>Speciality</span>
              <span>Location</span>
              <span>Rating</span>
              <span>Patients</span>
              <span>Status</span>
              <span></span>
            </div>
            {filtered.length === 0 ? (
              <Empty />
            ) : (
              <ul className="divide-y divide-white/[0.04]">
                {filtered.map((d) => (
                  <DesktopRow
                    key={d.id}
                    d={d}
                    open={openMenuFor === d.id}
                    onToggleMenu={() =>
                      setOpenMenuFor((prev) => (prev === d.id ? null : d.id))
                    }
                    onCloseMenu={() => setOpenMenuFor(null)}
                    onUpdateStatus={updateStatus}
                    onRemove={remove}
                    onShow={show}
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
            filtered.map((d) => (
              <MobileCard
                key={d.id}
                d={d}
                onUpdateStatus={updateStatus}
                onRemove={remove}
                onShow={show}
              />
            ))
          )}
        </ul>
      </section>

      <AddDoctorModal
        open={showAdd}
        onClose={() => setShowAdd(false)}
        onAdd={addDoctor}
      />
    </div>
  );
}

// ---- table row (desktop) ----

function DesktopRow({
  d,
  open,
  onToggleMenu,
  onCloseMenu,
  onUpdateStatus,
  onRemove,
  onShow,
}: {
  d: AdminDoctor;
  open: boolean;
  onToggleMenu: () => void;
  onCloseMenu: () => void;
  onUpdateStatus: (id: string, next: AdminStatus, msg: string) => void;
  onRemove: (id: string) => void;
  onShow: (msg: string, tone?: "success" | "error" | "info") => void;
}) {
  const status = STATUS_STYLES[d.status];
  return (
    <li className="grid grid-cols-[1.6fr_1.1fr_1.2fr_110px_110px_140px_60px] gap-3 px-6 py-3 items-center hover:bg-white/[0.02] transition">
      <div className="flex items-center gap-3 min-w-0">
        <span className="grid place-items-center w-9 h-9 rounded-full bg-gradient-to-br from-teal-400/50 to-cyan-500/30 font-display font-semibold text-xs text-white shrink-0 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.12)]">
          {d.avatar}
        </span>
        <div className="min-w-0">
          <p className="text-sm font-medium text-white truncate">{d.name}</p>
          <p className="text-xs text-white/45 truncate">{d.email}</p>
        </div>
      </div>
      <span className="text-sm text-white/75 truncate">{d.speciality}</span>
      <div className="text-sm text-white/75 truncate">
        <p>{d.location}</p>
        <p className="text-xs text-white/45">{d.city}</p>
      </div>
      <span className="inline-flex items-center gap-1 text-sm text-white/80">
        <Star className="w-3.5 h-3.5 text-amber-400 fill-amber-400" />
        <span className="tabular-nums font-semibold">
          {d.status === "pending" ? "—" : d.rating.toFixed(1)}
        </span>
      </span>
      <span className="text-sm text-white/80 tabular-nums">
        {d.patients.toLocaleString()}
      </span>
      <span
        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border w-fit ${status.class}`}
      >
        <span className={`w-1.5 h-1.5 rounded-full ${status.dot}`} />
        {status.label}
      </span>
      <div className="justify-self-end">
        <ActionsMenu
          d={d}
          open={open}
          onToggle={onToggleMenu}
          onClose={onCloseMenu}
          onUpdateStatus={onUpdateStatus}
          onRemove={onRemove}
          onShow={onShow}
        />
      </div>
    </li>
  );
}

// ---- mobile card ----

function MobileCard({
  d,
  onUpdateStatus,
  onRemove,
  onShow,
}: {
  d: AdminDoctor;
  onUpdateStatus: (id: string, next: AdminStatus, msg: string) => void;
  onRemove: (id: string) => void;
  onShow: (msg: string, tone?: "success" | "error" | "info") => void;
}) {
  const status = STATUS_STYLES[d.status];
  const [open, setOpen] = useState(false);
  return (
    <li className="bg-input border border-white/[0.06] rounded-xl p-4">
      <div className="flex items-start gap-3">
        <span className="grid place-items-center w-10 h-10 rounded-full bg-gradient-to-br from-teal-400/50 to-cyan-500/30 font-display font-semibold text-xs text-white shrink-0">
          {d.avatar}
        </span>
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-semibold text-white truncate">{d.name}</p>
            <ActionsMenu
              d={d}
              open={open}
              onToggle={() => setOpen((o) => !o)}
              onClose={() => setOpen(false)}
              onUpdateStatus={onUpdateStatus}
              onRemove={onRemove}
              onShow={onShow}
            />
          </div>
          <p className="text-xs text-white/55 truncate mt-0.5">{d.speciality}</p>
          <p className="text-xs text-white/45 truncate mt-1">
            {d.location}, {d.city}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
            <span className="inline-flex items-center gap-1 text-white/70">
              <Star className="w-3 h-3 text-amber-400 fill-amber-400" />
              {d.status === "pending" ? "—" : d.rating.toFixed(1)}
            </span>
            <span className="text-white/60">{d.patients} patients</span>
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border ${status.class}`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${status.dot}`} />
              {status.label}
            </span>
          </div>
        </div>
      </div>
    </li>
  );
}

// ---- actions menu ----

function ActionsMenu({
  d,
  open,
  onToggle,
  onClose,
  onUpdateStatus,
  onRemove,
  onShow,
}: {
  d: AdminDoctor;
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
  onUpdateStatus: (id: string, next: AdminStatus, msg: string) => void;
  onRemove: (id: string) => void;
  onShow: (msg: string, tone?: "success" | "error" | "info") => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onEsc);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onEsc);
    };
  }, [open, onClose]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={onToggle}
        aria-label="Actions"
        className={`grid place-items-center w-8 h-8 rounded-lg transition ${
          open
            ? "bg-input text-white"
            : "text-white/40 hover:text-white hover:bg-input"
        }`}
      >
        <MoreHorizontal className="w-4 h-4" />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -4, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.97 }}
            transition={{ duration: 0.12 }}
            className="absolute right-0 top-full mt-1 w-44 z-30 bg-[#15151a] border border-white/[0.08] rounded-lg shadow-2xl py-1.5 origin-top-right"
          >
            <MenuItem
              icon={<Eye className="w-3.5 h-3.5" />}
              onClick={() => {
                onShow(`Viewing ${d.name}`, "info");
                onClose();
              }}
            >
              View
            </MenuItem>
            {d.status !== "active" && (
              <MenuItem
                icon={<CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />}
                onClick={() =>
                  onUpdateStatus(d.id, "active", `${d.name} approved`)
                }
              >
                Approve
              </MenuItem>
            )}
            {d.status !== "suspended" && (
              <MenuItem
                icon={<Ban className="w-3.5 h-3.5 text-red-400" />}
                onClick={() =>
                  onUpdateStatus(d.id, "suspended", `${d.name} suspended`)
                }
              >
                Suspend
              </MenuItem>
            )}
            <MenuItem
              icon={<Pencil className="w-3.5 h-3.5" />}
              onClick={() => {
                onShow("Edit form coming soon", "info");
                onClose();
              }}
            >
              Edit
            </MenuItem>
            <div className="my-1 border-t border-white/[0.06]" />
            <MenuItem
              icon={<Trash2 className="w-3.5 h-3.5 text-red-400" />}
              danger
              onClick={() => onRemove(d.id)}
            >
              Remove
            </MenuItem>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function MenuItem({
  icon,
  onClick,
  children,
  danger,
}: {
  icon: React.ReactNode;
  onClick: () => void;
  children: React.ReactNode;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`w-full flex items-center gap-2.5 px-3 h-8 text-xs font-medium transition ${
        danger
          ? "text-red-300 hover:bg-red-500/10"
          : "text-white/80 hover:bg-white/[0.04]"
      }`}
    >
      {icon}
      {children}
    </button>
  );
}

// ---- add doctor modal ----

function AddDoctorModal({
  open,
  onClose,
  onAdd,
}: {
  open: boolean;
  onClose: () => void;
  onAdd: (d: AdminDoctor) => void;
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [specialityId, setSpecialityId] = useState(specialities[0]?.id ?? "");
  const [city, setCity] = useState("Harare");
  const [location, setLocation] = useState("");

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (open) {
      setName("");
      setEmail("");
      setPhone("");
      setSpecialityId(specialities[0]?.id ?? "");
      setCity("Harare");
      setLocation("");
    }
  }, [open]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const spec = specialities.find((s) => s.id === specialityId)!;
    const id = `d-new-${Date.now()}`;
    const initials = name
      .replace(/^Dr\.?\s+/i, "")
      .split(/\s+/)
      .map((p) => p[0])
      .slice(0, 2)
      .join("")
      .toUpperCase();
    onAdd({
      id,
      slug: id,
      name: name.trim(),
      speciality: spec.name,
      specialityId: spec.id,
      qualifications: "",
      location: location.trim(),
      city,
      rating: 0,
      reviews: 0,
      fee: { min: 30, max: 50, currency: "USD" },
      available: "this-week",
      avatar: initials || "DR",
      gender: "female",
      languages: ["English"],
      types: ["In-person"],
      bio: "",
      status: "pending",
      patients: 0,
      joinedAt: new Date().toISOString().slice(0, 10),
      email: email.trim(),
      phone: phone.trim(),
    });
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[60] grid place-items-center p-4"
        >
          <button
            onClick={onClose}
            aria-label="Close"
            className="absolute inset-0 bg-black/70 backdrop-blur-sm"
          />
          <motion.form
            onSubmit={submit}
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ type: "spring", stiffness: 300, damping: 28 }}
            className="relative w-full max-w-lg bg-[#111113] border border-white/[0.08] rounded-2xl shadow-2xl"
            role="dialog"
            aria-modal="true"
            aria-label="Add doctor"
          >
            <header className="px-5 py-4 border-b border-white/[0.06] flex items-center justify-between">
              <div>
                <h3 className="font-display font-semibold text-base">
                  Add doctor
                </h3>
                <p className="text-xs text-white/50 mt-0.5">
                  New doctors start as pending until verified.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="grid place-items-center w-8 h-8 rounded-lg hover:bg-input"
              >
                <X className="w-4 h-4" />
              </button>
            </header>
            <div className="p-5 space-y-4">
              <ModalField label="Full name">
                <ModalInput
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  placeholder="Dr. Jane Mukamuri"
                />
              </ModalField>
              <div className="grid grid-cols-2 gap-3">
                <ModalField label="Email">
                  <ModalInput
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    type="email"
                    required
                    placeholder="jane@medbook.zw"
                  />
                </ModalField>
                <ModalField label="Phone">
                  <ModalInput
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    inputMode="tel"
                    required
                    placeholder="+263 772 ..."
                  />
                </ModalField>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <ModalField label="Speciality">
                  <select
                    value={specialityId}
                    onChange={(e) => setSpecialityId(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-[8px] bg-[#1A1A1D] border border-white/[0.06] text-sm focus:outline-none focus:border-accent/50 focus:ring-2 focus:ring-accent/20 cursor-pointer"
                  >
                    {specialities.map((s) => (
                      <option key={s.id} value={s.id} className="bg-card">
                        {s.name}
                      </option>
                    ))}
                  </select>
                </ModalField>
                <ModalField label="City">
                  <select
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-[8px] bg-[#1A1A1D] border border-white/[0.06] text-sm focus:outline-none focus:border-accent/50 focus:ring-2 focus:ring-accent/20 cursor-pointer"
                  >
                    {["Harare", "Bulawayo", "Mutare", "Gweru", "Masvingo"].map(
                      (c) => (
                        <option key={c} value={c} className="bg-card">
                          {c}
                        </option>
                      )
                    )}
                  </select>
                </ModalField>
              </div>
              <ModalField label="Practice location">
                <ModalInput
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  required
                  placeholder="Avenues Clinic"
                />
              </ModalField>
            </div>
            <footer className="p-4 border-t border-white/[0.06] flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="h-10 px-4 rounded-lg bg-input border border-white/[0.06] text-sm text-white/80 hover:border-white/20"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="h-10 px-5 rounded-lg bg-accent text-black font-semibold text-sm inline-flex items-center gap-2 hover:bg-accent-hover transition"
              >
                <Plus className="w-4 h-4" />
                Add doctor
              </button>
            </footer>
          </motion.form>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function ModalField({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label className="block text-xs uppercase tracking-wider text-white/50 font-semibold mb-1.5">
        {label}
      </label>
      {children}
    </div>
  );
}

const ModalInput = (props: React.InputHTMLAttributes<HTMLInputElement>) => (
  <input
    {...props}
    className="w-full h-11 px-3.5 rounded-[8px] bg-[#1A1A1D] border border-white/[0.06] text-sm text-white placeholder:text-white/40 focus:outline-none focus:border-accent/50 focus:ring-2 focus:ring-accent/20 transition"
  />
);

function Empty() {
  return (
    <div className="px-5 py-16 text-center">
      <p className="text-sm text-white/60">No doctors match your filters.</p>
    </div>
  );
}
