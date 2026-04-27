"use client";

import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { X, Check } from "lucide-react";
import type { Doctor, AppointmentType } from "@/lib/data";
import { BookingStepDetails, type DetailsValues } from "./booking-step-details";
import { BookingStepPayment, type PaymentValues } from "./booking-step-payment";
import { BookingStepConfirmation } from "./booking-step-confirmation";

export type SelectedSlot = {
  doctor: Doctor;
  date: Date;
  slot: string;
  dayLabel: string;
};

type Step = 1 | 2 | 3;
const STEP_LABELS: Record<Step, string> = {
  1: "Details",
  2: "Payment",
  3: "Confirmation",
};

function paymentLabel(p: PaymentValues): string {
  if (p.method === "ecocash") return `EcoCash · ${p.phone}`;
  if (p.method === "onemoney") return `OneMoney · ${p.phone}`;
  return "Cash on Visit";
}

function makeReference(): string {
  // MBZ-#####  (5-digit)
  const n = 800 + Math.floor(Math.random() * 9000);
  return `MBZ-${String(n).padStart(5, "0")}`;
}

export function BookingDrawer({
  slot,
  onClose,
}: {
  slot: SelectedSlot | null;
  onClose: () => void;
}) {
  const [step, setStep] = useState<Step>(1);
  const [type, setType] = useState<AppointmentType>("In-person");
  const [details, setDetails] = useState<DetailsValues | null>(null);
  const [payment, setPayment] = useState<PaymentValues | null>(null);
  const [reference, setReference] = useState<string>("");

  // Use the higher fee end as billed amount (typical "from" pricing => max for booking)
  const amount = useMemo(
    () => slot?.doctor.fee.max ?? 0,
    [slot?.doctor.fee.max]
  );

  // Reset on slot change
  useEffect(() => {
    if (slot) {
      setStep(1);
      setType(slot.doctor.types[0] ?? "In-person");
      setDetails(null);
      setPayment(null);
      setReference("");
    }
  }, [slot]);

  // Lock body scroll
  useEffect(() => {
    if (!slot) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [slot]);

  // Close on Escape
  useEffect(() => {
    if (!slot) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [slot, onClose]);

  return (
    <AnimatePresence>
      {slot && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50"
        >
          <button
            aria-label="Close"
            onClick={onClose}
            className="absolute inset-0 bg-black/70 backdrop-blur-sm"
          />
          <motion.aside
            role="dialog"
            aria-modal="true"
            aria-label="Booking"
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "spring", stiffness: 320, damping: 32 }}
            className="absolute right-0 top-0 h-full w-full sm:w-[480px] bg-[#111113] border-l border-white/[0.06] shadow-2xl flex flex-col"
          >
            {/* Header */}
            <header className="px-6 pt-5 pb-4 border-b border-white/[0.06] shrink-0">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-[11px] uppercase tracking-wider text-white/40">
                    Step {step} of 3
                  </p>
                  <h3 className="font-display font-semibold text-base mt-0.5">
                    {STEP_LABELS[step]}
                  </h3>
                </div>
                <button
                  onClick={onClose}
                  aria-label="Close"
                  className="grid place-items-center w-9 h-9 rounded-lg hover:bg-input"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <Stepper step={step} />
            </header>

            {/* Body */}
            <div className="flex-1 min-h-0 flex flex-col">
              {step === 1 && (
                <BookingStepDetails
                  doctor={slot.doctor}
                  date={slot.date}
                  slot={slot.slot}
                  type={type}
                  onType={setType}
                  initial={details ?? undefined}
                  onSubmit={(v) => {
                    setDetails(v);
                    setStep(2);
                  }}
                />
              )}
              {step === 2 && (
                <BookingStepPayment
                  doctor={slot.doctor}
                  amount={amount}
                  initial={payment ?? undefined}
                  onBack={() => setStep(1)}
                  onSubmit={(v) => {
                    setPayment(v);
                    setReference(makeReference());
                    setStep(3);
                  }}
                />
              )}
              {step === 3 && details && payment && (
                <BookingStepConfirmation
                  doctor={slot.doctor}
                  date={slot.date}
                  slot={slot.slot}
                  type={type}
                  amount={amount}
                  patientName={details.fullName}
                  paymentLabel={paymentLabel(payment)}
                  reference={reference}
                  onDone={onClose}
                />
              )}
            </div>
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function Stepper({ step }: { step: Step }) {
  const items: { n: Step; label: string }[] = [
    { n: 1, label: "Details" },
    { n: 2, label: "Payment" },
    { n: 3, label: "Done" },
  ];
  return (
    <div className="mt-4 flex items-center gap-2">
      {items.map((it, i) => {
        const isDone = step > it.n;
        const isActive = step === it.n;
        return (
          <div key={it.n} className="flex items-center gap-2 flex-1">
            <div
              className={`grid place-items-center w-6 h-6 rounded-full text-[11px] font-semibold transition ${
                isDone
                  ? "bg-accent text-black"
                  : isActive
                  ? "bg-accent/15 text-accent border border-accent/50"
                  : "bg-input text-white/40 border border-white/[0.06]"
              }`}
            >
              {isDone ? <Check className="w-3.5 h-3.5" strokeWidth={3} /> : it.n}
            </div>
            {i < items.length - 1 && (
              <div className="flex-1 h-px bg-white/[0.06] relative overflow-hidden">
                <motion.div
                  initial={false}
                  animate={{ width: step > it.n ? "100%" : "0%" }}
                  transition={{ duration: 0.4 }}
                  className="absolute inset-y-0 left-0 bg-accent"
                />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
