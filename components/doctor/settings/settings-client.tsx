"use client";

import { useForm, Controller } from "react-hook-form";
import {
  User,
  Stethoscope,
  MapPin,
  Bell,
  Save,
  CheckCircle2,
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

  const onSubmit = (values: Form) => {
    reset(values);
    show("Changes applied to this sample profile.");
  };

  return (
    <form
      onSubmit={handleSubmit(onSubmit)}
      className="space-y-6 max-w-[1100px] mx-auto pb-24"
    >
      <div className="flex items-end justify-between gap-4 flex-wrap">
        <div>
          <h1 className="font-sans text-2xl md:text-3xl font-bold tracking-tight">
            Settings
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Profile, consultations and contact preferences.
          </p>
        </div>
      </div>

      {/* Personal */}
      <Section
        icon={<User className="w-4 h-4" />}
        title="Personal"
        subtitle="Name, qualifications and biography."
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="Full name">
            <Input
              aria-label="Full name"
              {...register("name", { required: true })}
            />
          </Field>
          <Field label="Speciality">
            <Input
              aria-label="Speciality"
              {...register("speciality", { required: true })}
            />
          </Field>
          <Field label="Qualifications" full>
            <Input
              aria-label="Qualifications"
              {...register("qualifications")}
              placeholder="MBChB, FCOG (SA)"
            />
          </Field>
          <Field label="Professional bio" full>
            <textarea
              aria-label="Professional bio"
              {...register("bio")}
              rows={4}
              placeholder="Tell patients about your background and approach…"
              className="w-full rounded bg-white border border-stone-200 px-3.5 py-3 text-sm placeholder:text-slate-600 focus:outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-700/20 transition resize-none"
            />
          </Field>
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
                aria-label="Minimum consultation fee in USD"
                {...register("feeMin", { valueAsNumber: true, min: 0 })}
                prefix="$"
              />
              <span className="text-slate-600 text-sm">–</span>
              <NumberInput
                aria-label="Maximum consultation fee in USD"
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
                        aria-pressed={active}
                        onClick={() => field.onChange(m)}
                        className={`h-11 rounded border text-sm font-semibold transition ${
                          active
                            ? "bg-teal-50 border-teal-700 text-teal-800"
                            : "bg-white border-stone-200 text-slate-600 hover:border-slate-300"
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
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
            <Input
              aria-label="Address"
              {...register("address")}
              placeholder="Clinic address"
            />
          </Field>
          <Field label="Directions">
            <textarea
              aria-label="Directions"
              {...register("directions")}
              rows={3}
              className="w-full rounded bg-white border border-stone-200 px-3.5 py-3 text-sm placeholder:text-slate-600 focus:outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-700/20 transition resize-none"
            />
          </Field>
          <Field label="Parking information">
            <Input aria-label="Parking information" {...register("parking")} />
          </Field>
        </div>
      </Section>

      {/* Notifications */}
      <Section
        icon={<Bell className="w-4 h-4" />}
        title="Notifications"
        subtitle="Choose how MedBook contacts you about new bookings and reminders."
      >
        <ul className="divide-y divide-stone-200">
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
        <div className="bg-white backdrop-blur-xl border border-stone-200 rounded-md p-3 flex flex-wrap items-center justify-between gap-3 shadow-md">
          <p className="text-sm text-slate-600 pl-2">
            {isDirty ? "You have unapplied edits." : "No unapplied edits."}
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!isDirty}
              onClick={() => reset()}
              className="h-10 px-4 rounded-lg bg-stone-50 border border-stone-200 text-sm text-slate-600 hover:border-slate-400 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              Discard
            </button>
            <button
              type="submit"
              disabled={!isDirty}
              className="h-10 px-5 rounded-lg bg-teal-800 text-white font-semibold text-sm inline-flex items-center gap-2 hover:bg-teal-900 transition disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Save className="w-4 h-4" />
              Apply changes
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
    <section className="bg-white border border-stone-200 rounded-md p-5 md:p-6">
      <header className="flex items-start gap-3 mb-5 pb-5 border-b border-stone-200">
        <span className="grid place-items-center w-9 h-9 rounded-lg bg-teal-50 border border-teal-200 text-teal-800 shrink-0">
          {icon}
        </span>
        <div>
          <h2 className="font-sans font-semibold text-base">{title}</h2>
          <p className="text-xs text-slate-600 mt-0.5">{subtitle}</p>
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
    <fieldset className={full ? "min-w-0 md:col-span-2" : "min-w-0"}>
      <legend className="block text-xs uppercase tracking-wider text-slate-600 font-semibold mb-1.5">
        {label}
      </legend>
      {children}
    </fieldset>
  );
}

const Input = (props: React.InputHTMLAttributes<HTMLInputElement>) => (
  <input
    {...props}
    className="w-full h-11 px-3.5 rounded bg-white border border-stone-200 text-sm text-slate-900 placeholder:text-slate-600 focus:outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-700/20 transition"
  />
);

const NumberInput = ({
  prefix,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & { prefix?: string }) => (
  <div className="relative">
    {prefix && (
      <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-slate-600 pointer-events-none">
        {prefix}
      </span>
    )}
    <input
      min="0"
      step="0.01"
      type="number"
      {...props}
      className={`w-full h-11 ${
        prefix ? "pl-7" : "pl-3.5"
      } pr-3.5 rounded bg-white border border-stone-200 text-sm text-slate-900 focus:outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-700/20 transition tabular-nums`}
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
      aria-pressed={checked}
      onClick={() => onChange(!checked)}
      className={`flex items-center gap-3 p-3.5 rounded border text-left transition ${
        checked
          ? "bg-teal-50 border-teal-700"
          : "bg-white border-stone-200 hover:border-slate-300"
      }`}
    >
      <span
        className={`grid place-items-center w-9 h-9 rounded-lg shrink-0 ${
          checked
            ? "bg-teal-100 text-teal-800"
            : "bg-stone-100 text-slate-600 border border-stone-200"
        }`}
      >
        {icon}
      </span>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium text-slate-900">{label}</p>
        <p className="text-[11px] text-slate-600 truncate">{desc}</p>
      </div>
      {checked && <CheckCircle2 className="w-4 h-4 text-teal-800 shrink-0" />}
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
      <span className="grid place-items-center w-9 h-9 rounded-lg bg-stone-50 border border-stone-200 text-slate-600 shrink-0">
        {icon}
      </span>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium text-slate-900">{title}</p>
        <p className="text-xs text-slate-600 mt-0.5">{desc}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-label={title}
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative w-11 h-6 rounded-full border transition shrink-0 ${
          checked ? "bg-teal-800 border-teal-800" : "bg-white border-slate-300"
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
