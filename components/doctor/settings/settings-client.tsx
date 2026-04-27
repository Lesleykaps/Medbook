"use client";

import { useState } from "react";
import { useForm, Controller } from "react-hook-form";
import {
  User,
  Stethoscope,
  MapPin,
  Bell,
  Save,
  Loader2,
  Camera,
  CheckCircle2,
  Trash2,
  Phone,
  Globe,
} from "lucide-react";
import { getDoctorById } from "@/lib/data";
import { useToast } from "../toast";

type Form = {
  name: string;
  speciality: string;
  qualifications: string;
  bio: string;
  feeMin: number;
  feeMax: number;
  duration: 30 | 45 | 60;
  inPerson: boolean;
  online: boolean;
  address: string;
  directions: string;
  parking: string;
  notifyWhatsapp: boolean;
  notifyEmail: boolean;
  notifySms: boolean;
};

export function SettingsClient() {
  const d = getDoctorById("d1")!;
  const { show } = useToast();
  const [saving, setSaving] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    control,
    formState: { isDirty },
  } = useForm<Form>({
    defaultValues: {
      name: d.name,
      speciality: d.speciality,
      qualifications: d.qualifications,
      bio: d.bio,
      feeMin: d.fee.min,
      feeMax: d.fee.max,
      duration: 30,
      inPerson: d.types.includes("In-person"),
      online: d.types.includes("Online"),
      address: `${d.location}, ${d.city}, Zimbabwe`,
      directions:
        "Enter the main lobby and take the lift to the 3rd floor. Reception is on your right.",
      parking: "Free on-site parking available for patients.",
      notifyWhatsapp: true,
      notifyEmail: true,
      notifySms: false,
    },
  });

  const onSubmit = async (values: Form) => {
    setSaving(true);
    await new Promise((r) => setTimeout(r, 1000));
    setSaving(false);
    reset(values);
    show("Settings saved successfully");
  };

  return (
    <form
      onSubmit={handleSubmit(onSubmit)}
      className="space-y-6 max-w-[1100px] mx-auto pb-24"
    >
      <div className="flex items-end justify-between gap-4 flex-wrap">
        <div>
          <h1 className="font-display text-2xl md:text-3xl font-bold tracking-tight">
            Settings
          </h1>
          <p className="text-sm text-white/60 mt-1">
            Manage your profile, consultation, location and notifications.
          </p>
        </div>
      </div>

      {/* Personal */}
      <Section
        icon={<User className="w-4 h-4" />}
        title="Personal"
        subtitle="How patients see you across MedBook."
      >
        <div className="grid md:grid-cols-[140px_1fr] gap-6 items-start">
          {/* Photo placeholder */}
          <div className="space-y-2">
            <div className="relative w-[120px] h-[120px] rounded-2xl bg-gradient-to-br from-teal-400/60 to-cyan-500/40 grid place-items-center font-display font-bold text-3xl text-white shadow-[inset_0_0_0_1px_rgba(255,255,255,0.15)]">
              {d.avatar}
              <button
                type="button"
                aria-label="Change photo"
                className="absolute -bottom-2 -right-2 grid place-items-center w-9 h-9 rounded-full bg-accent text-black border-2 border-[#09090B] hover:bg-accent-hover transition"
              >
                <Camera className="w-4 h-4" />
              </button>
            </div>
            <button
              type="button"
              className="w-full text-xs text-white/50 hover:text-red-400 inline-flex items-center justify-center gap-1.5 transition"
            >
              <Trash2 className="w-3 h-3" />
              Remove photo
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Field label="Full name">
              <Input {...register("name", { required: true })} />
            </Field>
            <Field label="Speciality">
              <Input {...register("speciality", { required: true })} />
            </Field>
            <Field label="Qualifications" full>
              <Input
                {...register("qualifications")}
                placeholder="MBChB, FCOG (SA)"
              />
            </Field>
            <Field label="Professional bio" full>
              <textarea
                {...register("bio")}
                rows={4}
                placeholder="Tell patients about your background and approach…"
                className="w-full rounded-[8px] bg-[#1A1A1D] border border-white/[0.06] px-3.5 py-3 text-sm placeholder:text-white/40 focus:outline-none focus:border-accent/50 focus:ring-2 focus:ring-accent/20 transition resize-none"
              />
            </Field>
          </div>
        </div>
      </Section>

      {/* Consultation */}
      <Section
        icon={<Stethoscope className="w-4 h-4" />}
        title="Consultation"
        subtitle="Pricing, duration and the formats you offer."
      >
        <div className="grid md:grid-cols-2 gap-4">
          <Field label="Fee range (USD)">
            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
              <NumberInput
                {...register("feeMin", { valueAsNumber: true, min: 0 })}
                prefix="$"
              />
              <span className="text-white/40 text-sm">–</span>
              <NumberInput
                {...register("feeMax", { valueAsNumber: true, min: 0 })}
                prefix="$"
              />
            </div>
          </Field>

          <Field label="Default duration">
            <Controller
              control={control}
              name="duration"
              render={({ field }) => (
                <div className="grid grid-cols-3 gap-2">
                  {[30, 45, 60].map((m) => {
                    const active = field.value === m;
                    return (
                      <button
                        key={m}
                        type="button"
                        onClick={() => field.onChange(m)}
                        className={`h-11 rounded-[8px] border text-sm font-semibold transition ${
                          active
                            ? "bg-accent/10 border-accent/50 text-accent shadow-[0_0_0_3px_rgba(45,212,191,0.10)]"
                            : "bg-[#1A1A1D] border-white/[0.06] text-white/70 hover:border-white/15"
                        }`}
                      >
                        {m} min
                      </button>
                    );
                  })}
                </div>
              )}
            />
          </Field>

          <Field label="Types offered" full>
            <div className="grid grid-cols-2 gap-3">
              <Controller
                control={control}
                name="inPerson"
                render={({ field }) => (
                  <TypeChip
                    label="In-person"
                    desc="Patients visit your clinic"
                    icon={<Stethoscope className="w-4 h-4" />}
                    checked={field.value}
                    onChange={field.onChange}
                  />
                )}
              />
              <Controller
                control={control}
                name="online"
                render={({ field }) => (
                  <TypeChip
                    label="Online"
                    desc="Video consultation"
                    icon={<Globe className="w-4 h-4" />}
                    checked={field.value}
                    onChange={field.onChange}
                  />
                )}
              />
            </div>
          </Field>
        </div>
      </Section>

      {/* Location */}
      <Section
        icon={<MapPin className="w-4 h-4" />}
        title="Location"
        subtitle="Where in-person appointments take place."
      >
        <div className="space-y-4">
          <Field label="Address">
            <Input {...register("address")} placeholder="Clinic address" />
          </Field>
          <Field label="Directions">
            <textarea
              {...register("directions")}
              rows={3}
              className="w-full rounded-[8px] bg-[#1A1A1D] border border-white/[0.06] px-3.5 py-3 text-sm placeholder:text-white/40 focus:outline-none focus:border-accent/50 focus:ring-2 focus:ring-accent/20 transition resize-none"
            />
          </Field>
          <Field label="Parking information">
            <Input {...register("parking")} />
          </Field>
        </div>
      </Section>

      {/* Notifications */}
      <Section
        icon={<Bell className="w-4 h-4" />}
        title="Notifications"
        subtitle="Choose how MedBook contacts you about new bookings and reminders."
      >
        <ul className="divide-y divide-white/[0.04]">
          <Controller
            control={control}
            name="notifyWhatsapp"
            render={({ field }) => (
              <ToggleRow
                title="WhatsApp"
                desc="Instant booking alerts and patient messages."
                icon={<Phone className="w-4 h-4" />}
                checked={field.value}
                onChange={field.onChange}
              />
            )}
          />
          <Controller
            control={control}
            name="notifyEmail"
            render={({ field }) => (
              <ToggleRow
                title="Email"
                desc="Daily summaries, payment receipts and weekly reports."
                icon={<Bell className="w-4 h-4" />}
                checked={field.value}
                onChange={field.onChange}
              />
            )}
          />
          <Controller
            control={control}
            name="notifySms"
            render={({ field }) => (
              <ToggleRow
                title="SMS"
                desc="Critical alerts only (failed payments, urgent cancellations)."
                icon={<Phone className="w-4 h-4" />}
                checked={field.value}
                onChange={field.onChange}
              />
            )}
          />
        </ul>
      </Section>

      {/* Save bar */}
      <div className="sticky bottom-4 z-20">
        <div className="bg-[#111113]/90 backdrop-blur-xl border border-white/[0.08] rounded-2xl p-3 flex items-center justify-between gap-3 shadow-2xl">
          <p className="text-sm text-white/60 pl-2">
            {isDirty
              ? "You have unsaved changes."
              : "All changes are saved."}
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!isDirty || saving}
              onClick={() => reset()}
              className="h-10 px-4 rounded-lg bg-input border border-white/[0.06] text-sm text-white/70 hover:border-white/20 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              Discard
            </button>
            <button
              type="submit"
              disabled={!isDirty || saving}
              className="h-10 px-5 rounded-lg bg-accent text-black font-semibold text-sm inline-flex items-center gap-2 hover:bg-accent-hover transition disabled:opacity-50 disabled:cursor-not-allowed shadow-[0_0_0_1px_rgba(45,212,191,0.4),0_8px_24px_-8px_rgba(45,212,191,0.6)]"
            >
              {saving ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Saving…
                </>
              ) : (
                <>
                  <Save className="w-4 h-4" />
                  Save Changes
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </form>
  );
}

// ---- primitives ----

function Section({
  icon,
  title,
  subtitle,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  return (
    <section className="bg-[#111113] border border-white/[0.06] rounded-[14px] p-5 md:p-6">
      <header className="flex items-start gap-3 mb-5 pb-5 border-b border-white/[0.06]">
        <span className="grid place-items-center w-9 h-9 rounded-lg bg-accent/10 border border-accent/30 text-accent shrink-0">
          {icon}
        </span>
        <div>
          <h2 className="font-display font-semibold text-base">{title}</h2>
          <p className="text-xs text-white/50 mt-0.5">{subtitle}</p>
        </div>
      </header>
      {children}
    </section>
  );
}

function Field({
  label,
  full,
  children,
}: {
  label: string;
  full?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className={full ? "md:col-span-2" : ""}>
      <label className="block text-xs uppercase tracking-wider text-white/50 font-semibold mb-1.5">
        {label}
      </label>
      {children}
    </div>
  );
}

const Input = (props: React.InputHTMLAttributes<HTMLInputElement>) => (
  <input
    {...props}
    className="w-full h-11 px-3.5 rounded-[8px] bg-[#1A1A1D] border border-white/[0.06] text-sm text-white placeholder:text-white/40 focus:outline-none focus:border-accent/50 focus:ring-2 focus:ring-accent/20 transition"
  />
);

const NumberInput = ({
  prefix,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & { prefix?: string }) => (
  <div className="relative">
    {prefix && (
      <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-white/50 pointer-events-none">
        {prefix}
      </span>
    )}
    <input
      type="number"
      {...props}
      className={`w-full h-11 ${
        prefix ? "pl-7" : "pl-3.5"
      } pr-3.5 rounded-[8px] bg-[#1A1A1D] border border-white/[0.06] text-sm text-white focus:outline-none focus:border-accent/50 focus:ring-2 focus:ring-accent/20 transition tabular-nums`}
    />
  </div>
);

function TypeChip({
  label,
  desc,
  icon,
  checked,
  onChange,
}: {
  label: string;
  desc: string;
  icon: React.ReactNode;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className={`flex items-center gap-3 p-3.5 rounded-[8px] border text-left transition ${
        checked
          ? "bg-accent/[0.06] border-accent/50 shadow-[0_0_0_3px_rgba(45,212,191,0.10)]"
          : "bg-[#1A1A1D] border-white/[0.06] hover:border-white/15"
      }`}
    >
      <span
        className={`grid place-items-center w-9 h-9 rounded-lg shrink-0 ${
          checked
            ? "bg-accent/15 text-accent"
            : "bg-card text-white/70 border border-white/[0.06]"
        }`}
      >
        {icon}
      </span>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium text-white">{label}</p>
        <p className="text-[11px] text-white/50 truncate">{desc}</p>
      </div>
      {checked && <CheckCircle2 className="w-4 h-4 text-accent shrink-0" />}
    </button>
  );
}

function ToggleRow({
  title,
  desc,
  icon,
  checked,
  onChange,
}: {
  title: string;
  desc: string;
  icon: React.ReactNode;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <li className="flex items-center gap-4 py-4">
      <span className="grid place-items-center w-9 h-9 rounded-lg bg-input border border-white/[0.06] text-white/70 shrink-0">
        {icon}
      </span>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium text-white">{title}</p>
        <p className="text-xs text-white/50 mt-0.5">{desc}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative w-11 h-6 rounded-full border transition shrink-0 ${
          checked
            ? "bg-accent border-accent"
            : "bg-[#1A1A1D] border-white/15"
        }`}
      >
        <span
          className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform ${
            checked ? "translate-x-5" : ""
          }`}
        />
      </button>
    </li>
  );
}
