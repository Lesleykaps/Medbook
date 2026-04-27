"use client";

import { useState } from "react";
import { ArrowLeft, ArrowRight, Banknote, Phone, Smartphone, Wallet, AlertTriangle, ShieldCheck } from "lucide-react";
import type { Doctor } from "@/lib/data";

export type PaymentMethod = "ecocash" | "onemoney" | "cash";

export type PaymentValues = {
  method: PaymentMethod;
  phone?: string;
};

const METHODS: {
  id: PaymentMethod;
  name: string;
  tagline: string;
  icon: typeof Smartphone;
  badge: string;
  badgeClass: string;
}[] = [
  {
    id: "ecocash",
    name: "EcoCash",
    tagline: "USSD prompt to your phone",
    icon: Smartphone,
    badge: "Most popular",
    badgeClass: "bg-accent/15 text-accent border-accent/30",
  },
  {
    id: "onemoney",
    name: "OneMoney",
    tagline: "USSD prompt to your phone",
    icon: Wallet,
    badge: "NetOne",
    badgeClass: "bg-orange-500/15 text-orange-300 border-orange-500/30",
  },
  {
    id: "cash",
    name: "Cash on Visit",
    tagline: "Pay at the office",
    icon: Banknote,
    badge: "No prepay",
    badgeClass: "bg-white/5 text-white/60 border-white/10",
  },
];

function formatPhonePlaceholder(m: PaymentMethod) {
  return m === "onemoney" ? "0712 345 678" : "0772 123 456";
}

const phoneRegex: Record<PaymentMethod, RegExp> = {
  ecocash: /^(\+?263|0)?7[78]\d{7}$/,
  onemoney: /^(\+?263|0)?71\d{7}$/,
  cash: /.*/,
};

export function BookingStepPayment({
  doctor,
  amount,
  initial,
  onBack,
  onSubmit,
}: {
  doctor: Doctor;
  amount: number;
  initial?: PaymentValues;
  onBack: () => void;
  onSubmit: (v: PaymentValues) => void;
}) {
  const [method, setMethod] = useState<PaymentMethod>(initial?.method ?? "ecocash");
  const [phone, setPhone] = useState(initial?.phone ?? "");
  const [error, setError] = useState<string | null>(null);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (method !== "cash") {
      const ok = phoneRegex[method].test(phone.trim());
      if (!ok) {
        setError(
          `Enter a valid ${method === "ecocash" ? "Econet (077/078)" : "NetOne (071)"} number`
        );
        return;
      }
    }
    setError(null);
    onSubmit({ method, phone: method === "cash" ? undefined : phone.trim() });
  };

  return (
    <form onSubmit={submit} className="flex flex-col h-full overflow-hidden" noValidate>
      <div className="flex-1 overflow-y-auto px-6 py-6 space-y-6">
        {/* Amount summary */}
        <div className="bg-input border border-white/[0.06] rounded-xl p-5 flex items-center justify-between">
          <div>
            <p className="text-xs uppercase tracking-wider text-white/50">
              Amount due
            </p>
            <p className="font-display text-3xl font-bold tracking-tight">
              ${amount}
            </p>
          </div>
          <div className="text-right">
            <p className="text-xs text-white/50">{doctor.name}</p>
            <p className="text-xs text-accent">{doctor.speciality}</p>
          </div>
        </div>

        {/* Method radio cards */}
        <div className="space-y-2.5">
          <p className="text-xs uppercase tracking-wider text-white/50 font-semibold">
            Choose payment method
          </p>
          {METHODS.map((m) => {
            const active = method === m.id;
            const Icon = m.icon;
            return (
              <label
                key={m.id}
                className={`flex items-center gap-4 p-4 rounded-xl border cursor-pointer transition ${
                  active
                    ? "bg-accent/[0.06] border-accent/50 shadow-[0_0_0_3px_rgba(45,212,191,0.10)]"
                    : "bg-input border-white/[0.06] hover:border-white/15"
                }`}
              >
                <input
                  type="radio"
                  name="payment"
                  className="sr-only"
                  checked={active}
                  onChange={() => {
                    setMethod(m.id);
                    setError(null);
                  }}
                />
                <span
                  className={`grid place-items-center w-11 h-11 rounded-xl shrink-0 ${
                    active
                      ? "bg-accent/15 text-accent"
                      : "bg-card text-white/70 border border-white/[0.06]"
                  }`}
                >
                  <Icon className="w-5 h-5" />
                </span>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-semibold text-white">{m.name}</p>
                    <span
                      className={`text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded-full border font-medium ${m.badgeClass}`}
                    >
                      {m.badge}
                    </span>
                  </div>
                  <p className="text-xs text-white/50 mt-0.5">{m.tagline}</p>
                </div>
                <span
                  className={`grid place-items-center w-5 h-5 rounded-full border-2 shrink-0 transition ${
                    active ? "border-accent" : "border-white/20"
                  }`}
                >
                  {active && (
                    <span className="w-2 h-2 rounded-full bg-accent" />
                  )}
                </span>
              </label>
            );
          })}
        </div>

        {/* Method-specific input */}
        {method === "cash" ? (
          <div className="rounded-xl border border-white/[0.06] bg-input p-5">
            <p className="text-sm font-medium text-white">
              Pay at the office
            </p>
            <p className="text-xs text-white/60 mt-1.5 leading-relaxed">
              Your appointment is still confirmed. Bring{" "}
              <span className="font-semibold text-accent">${amount}</span> in
              cash on the day of your visit. Receipt issued at reception.
            </p>
          </div>
        ) : (
          <div>
            <p className="text-xs uppercase tracking-wider text-white/50 font-semibold mb-1.5">
              {method === "ecocash" ? "EcoCash number" : "OneMoney number"}
            </p>
            <div className="relative">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-white/40">
                <Phone className="w-4 h-4" />
              </span>
              <input
                value={phone}
                onChange={(e) => {
                  setPhone(e.target.value);
                  if (error) setError(null);
                }}
                placeholder={formatPhonePlaceholder(method)}
                inputMode="tel"
                className="w-full h-11 pl-10 pr-3.5 rounded-xl bg-input border border-white/[0.06] text-sm text-white placeholder:text-white/40 focus:outline-none focus:border-accent/50 focus:ring-2 focus:ring-accent/20 transition"
              />
            </div>
            {error && (
              <p className="mt-1.5 text-xs text-red-400 flex items-center gap-1">
                <AlertTriangle className="w-3 h-3" />
                {error}
              </p>
            )}
            <p className="mt-2.5 text-xs text-white/60 leading-relaxed">
              You&apos;ll receive a USSD prompt for{" "}
              <span className="font-semibold text-white">${amount}</span> on{" "}
              <span className="font-mono">{phone || formatPhonePlaceholder(method)}</span>.
              Enter your PIN to authorise.
            </p>
          </div>
        )}

        {/* Trust */}
        <div className="flex items-start gap-2 text-xs text-white/50">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
          <p>
            Secured by MedBook. Free cancellation up to 2 hours before your
            appointment with full refund.
          </p>
        </div>
      </div>

      {/* Footer */}
      <footer className="p-4 border-t border-white/[0.06] shrink-0 bg-card flex items-center gap-3">
        <button
          type="button"
          onClick={onBack}
          className="h-12 px-4 rounded-xl bg-input border border-white/[0.06] text-sm text-white/80 hover:border-white/20 inline-flex items-center gap-1.5"
        >
          <ArrowLeft className="w-4 h-4" />
          Back
        </button>
        <button
          type="submit"
          className="flex-1 h-12 rounded-xl bg-accent text-black font-semibold text-sm inline-flex items-center justify-center gap-2 hover:bg-accent-hover transition shadow-[0_0_0_1px_rgba(45,212,191,0.4),0_12px_32px_-8px_rgba(45,212,191,0.7)] active:scale-[0.98]"
        >
          Confirm Booking
          <ArrowRight className="w-4 h-4" />
        </button>
      </footer>
    </form>
  );
}
