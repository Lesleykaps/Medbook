"use client";

import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  CalendarCheck,
  MapPin,
  Stethoscope,
  Video,
  AlertTriangle,
  ArrowRight,
  Phone,
  Mail,
} from "lucide-react";
import type { Doctor, AppointmentType } from "@/lib/data";
import { formatFee } from "@/lib/data";

export const detailsSchema = z.object({
  fullName: z
    .string()
    .min(2, "Please enter your full name")
    .max(80, "Name is too long"),
  whatsapp: z
    .string()
    .min(1, "WhatsApp number is required")
    .regex(
      /^(\+?263|0)?7[1378]\d{7}$/,
      "Enter a valid Zimbabwe mobile (e.g. 0772 123 456)"
    ),
  email: z
    .string()
    .email("Enter a valid email")
    .optional()
    .or(z.literal("")),
  dob: z
    .string()
    .min(1, "Date of birth is required")
    .refine((v) => {
      const d = new Date(v);
      return !isNaN(d.getTime()) && d < new Date() && d > new Date("1900-01-01");
    }, "Enter a valid past date"),
  gender: z.enum(["female", "male", "other"], {
    error: "Please select",
  }),
  reason: z
    .string()
    .min(10, "Please give a brief reason (10+ chars)")
    .max(500, "Too long"),
  emergency: z.boolean().default(false),
});

export type DetailsValues = z.infer<typeof detailsSchema>;

export function BookingStepDetails({
  doctor,
  date,
  slot,
  type,
  onType,
  initial,
  onSubmit,
}: {
  doctor: Doctor;
  date: Date;
  slot: string;
  type: AppointmentType;
  onType: (t: AppointmentType) => void;
  initial?: Partial<DetailsValues>;
  onSubmit: (v: DetailsValues) => void;
}) {
  const {
    register,
    handleSubmit,
    control,
    formState: { errors },
  } = useForm<z.input<typeof detailsSchema>, unknown, DetailsValues>({
    resolver: zodResolver(detailsSchema),
    mode: "onBlur",
    defaultValues: {
      fullName: initial?.fullName ?? "",
      whatsapp: initial?.whatsapp ?? "",
      email: initial?.email ?? "",
      dob: initial?.dob ?? "",
      gender: initial?.gender ?? undefined,
      reason: initial?.reason ?? "",
      emergency: initial?.emergency ?? false,
    },
  });

  const emergency = useWatch({ control, name: "emergency" });
  const dateLabel = date.toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });

  return (
    <form
      onSubmit={handleSubmit(onSubmit)}
      className="flex flex-col h-full overflow-hidden"
      noValidate
    >
      <div className="flex-1 overflow-y-auto px-6 py-6 space-y-7">
        {/* Doctor mini-card */}
        <div className="flex items-center gap-4 bg-input border border-white/[0.06] rounded-xl p-4">
          <div className="w-12 h-12 rounded-full bg-gradient-to-br from-teal-400/60 to-cyan-500/40 grid place-items-center font-display font-bold text-white shrink-0">
            {doctor.avatar}
          </div>
          <div className="flex-1 min-w-0">
            <p className="font-display font-semibold truncate">{doctor.name}</p>
            <p className="text-xs text-accent truncate">{doctor.speciality}</p>
          </div>
          <div className="text-right shrink-0">
            <p className="text-[10px] uppercase tracking-wider text-white/40">
              Fee
            </p>
            <p className="font-display font-bold text-sm">{formatFee(doctor.fee)}</p>
          </div>
        </div>

        {/* Slot summary */}
        <div className="space-y-3">
          <Row
            icon={<CalendarCheck className="w-4 h-4" />}
            label="Date & time"
            value={
              <>
                <span className="text-white">{dateLabel}</span>
                <span className="block text-accent font-semibold">{slot}</span>
              </>
            }
          />
          <Row
            icon={<MapPin className="w-4 h-4" />}
            label="Location"
            value={
              <>
                {doctor.location}
                <span className="block text-white/50 text-xs">{doctor.city}</span>
              </>
            }
          />
        </div>

        {/* Type toggle */}
        {doctor.types.length > 1 && (
          <Field label="Consultation type">
            <div className="grid grid-cols-2 gap-2">
              {doctor.types.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => onType(t)}
                  className={`h-11 rounded-xl text-sm font-medium border inline-flex items-center justify-center gap-2 transition ${
                    type === t
                      ? "bg-accent/10 border-accent/50 text-accent"
                      : "bg-input border-white/[0.06] text-white/70 hover:border-white/20"
                  }`}
                >
                  {t === "Online" ? (
                    <Video className="w-4 h-4" />
                  ) : (
                    <Stethoscope className="w-4 h-4" />
                  )}
                  {t}
                </button>
              ))}
            </div>
          </Field>
        )}

        {/* Form */}
        <div className="space-y-4">
          <Field label="Full name" error={errors.fullName?.message}>
            <Input
              {...register("fullName")}
              placeholder="e.g. Tendai Moyo"
              autoComplete="name"
            />
          </Field>

          <Field label="WhatsApp number" error={errors.whatsapp?.message}>
            <InputWithIcon
              icon={<Phone className="w-4 h-4" />}
              {...register("whatsapp")}
              placeholder="0772 123 456"
              inputMode="tel"
              autoComplete="tel"
            />
          </Field>

          <Field
            label="Email"
            optional
            error={errors.email?.message}
          >
            <InputWithIcon
              icon={<Mail className="w-4 h-4" />}
              {...register("email")}
              type="email"
              placeholder="you@example.com"
              autoComplete="email"
            />
          </Field>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Date of birth" error={errors.dob?.message}>
              <Input type="date" {...register("dob")} />
            </Field>
            <Field label="Gender" error={errors.gender?.message}>
              <Select {...register("gender")}>
                <option value="" className="bg-card">Select…</option>
                <option value="female" className="bg-card">Female</option>
                <option value="male" className="bg-card">Male</option>
                <option value="other" className="bg-card">Other</option>
              </Select>
            </Field>
          </div>

          <Field label="Reason for visit" error={errors.reason?.message}>
            <textarea
              {...register("reason")}
              rows={3}
              placeholder="Briefly describe your symptoms or reason"
              className="w-full rounded-xl bg-input border border-white/[0.06] px-3.5 py-3 text-sm text-white placeholder:text-white/40 focus:outline-none focus:border-accent/50 focus:ring-2 focus:ring-accent/20 transition resize-none"
            />
          </Field>

          {/* Emergency */}
          <label className="flex items-start gap-3 cursor-pointer bg-input border border-white/[0.06] rounded-xl p-4">
            <input
              type="checkbox"
              {...register("emergency")}
              className="sr-only peer"
            />
            <span className="grid place-items-center w-5 h-5 rounded-md border border-white/15 bg-card peer-checked:bg-red-500 peer-checked:border-red-500 transition shrink-0 mt-0.5">
              <svg
                className="w-3 h-3 text-white opacity-0 peer-checked:opacity-100"
                fill="none"
                stroke="currentColor"
                strokeWidth="3"
                viewBox="0 0 24 24"
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
              </svg>
            </span>
            <div>
              <p className="text-sm font-medium text-white">
                This is an emergency
              </p>
              <p className="text-xs text-white/50 mt-0.5">
                Tick this if you require urgent attention.
              </p>
            </div>
          </label>

          {emergency && (
            <div className="flex gap-3 p-4 rounded-xl bg-red-500/10 border border-red-500/40">
              <AlertTriangle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
              <div className="text-sm">
                <p className="font-semibold text-red-300">
                  For life-threatening emergencies, call 994 immediately.
                </p>
                <p className="text-red-200/80 mt-1 text-xs leading-relaxed">
                  MedBook bookings are not for emergencies. If this is urgent,
                  please call <span className="font-mono font-semibold">994</span> or go to your
                  nearest emergency department.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Footer */}
      <footer className="p-4 border-t border-white/[0.06] shrink-0 bg-card">
        <button
          type="submit"
          className="w-full h-12 rounded-xl bg-accent text-black font-semibold text-sm inline-flex items-center justify-center gap-2 hover:bg-accent-hover transition shadow-[0_0_0_1px_rgba(45,212,191,0.4),0_12px_32px_-8px_rgba(45,212,191,0.7)] active:scale-[0.98]"
        >
          Continue to Payment
          <ArrowRight className="w-4 h-4" />
        </button>
      </footer>
    </form>
  );
}

// ---- field primitives ----

function Field({
  label,
  error,
  optional,
  children,
}: {
  label: string;
  error?: string;
  optional?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div>
      <div className="flex items-center justify-between mb-1.5">
        <label className="text-xs uppercase tracking-wider text-white/50 font-semibold">
          {label}
        </label>
        {optional && (
          <span className="text-[10px] text-white/40">Optional</span>
        )}
      </div>
      {children}
      {error && (
        <p className="mt-1.5 text-xs text-red-400 flex items-center gap-1">
          <AlertTriangle className="w-3 h-3" />
          {error}
        </p>
      )}
    </div>
  );
}

const Input = (props: React.InputHTMLAttributes<HTMLInputElement>) => (
  <input
    {...props}
    className="w-full h-11 px-3.5 rounded-xl bg-input border border-white/[0.06] text-sm text-white placeholder:text-white/40 focus:outline-none focus:border-accent/50 focus:ring-2 focus:ring-accent/20 transition"
  />
);

const Select = (props: React.SelectHTMLAttributes<HTMLSelectElement>) => (
  <select
    {...props}
    className="w-full h-11 px-3.5 rounded-xl bg-input border border-white/[0.06] text-sm text-white focus:outline-none focus:border-accent/50 focus:ring-2 focus:ring-accent/20 transition appearance-none cursor-pointer"
  />
);

const InputWithIcon = ({
  icon,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & { icon: React.ReactNode }) => (
  <div className="relative">
    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-white/40">
      {icon}
    </span>
    <input
      {...props}
      className="w-full h-11 pl-10 pr-3.5 rounded-xl bg-input border border-white/[0.06] text-sm text-white placeholder:text-white/40 focus:outline-none focus:border-accent/50 focus:ring-2 focus:ring-accent/20 transition"
    />
  </div>
);

function Row({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: React.ReactNode;
}) {
  return (
    <div className="flex items-start gap-3">
      <span className="grid place-items-center w-9 h-9 rounded-lg bg-input border border-white/[0.06] text-accent shrink-0">
        {icon}
      </span>
      <div className="flex-1 min-w-0">
        <p className="text-xs text-white/50">{label}</p>
        <p className="text-sm font-medium text-white/90">{value}</p>
      </div>
    </div>
  );
}
