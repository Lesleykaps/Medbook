export type Role = "patient" | "doctor" | "admin";
export const walletMethods = ["ecocash", "onemoney"] as const;
export type WalletMethod = (typeof walletMethods)[number];
export type PaymentMethod = "clinic" | WalletMethod;
export type PaymentStatus =
  | "due"
  | "void"
  | "pending"
  | "paid"
  | "failed"
  | "refunded";
export type WalletMode = "simulator" | "paynow-test" | "unavailable";
export type WalletAvailability = {
  mode: WalletMode;
  methods: readonly WalletMethod[];
};
export type TestScenario = "success" | "delayed" | "cancelled" | "insufficient";
export type Checkout = {
  method: PaymentMethod;
  scenario?: TestScenario;
  email?: string;
};
export type EmailMode = "preview" | "resend" | "resend-test";
export const appointmentStatusLabels = {
  awaiting_payment: "Awaiting payment",
  confirmed: "Confirmed",
  expired: "Hold expired",
  cancelled: "Cancelled",
} as const;
export const noticeKindLabels = {
  confirmation: "Appointment confirmed",
  reschedule: "Appointment rescheduled",
  cancellation: "Appointment cancelled",
  reminder: "Appointment reminder",
} as const;
export const deliveryLabels = {
  scheduled: "Scheduled",
  sending: "Sending",
  accepted: "Provider accepted",
  delivered: "Delivered",
  preview: "Email preview",
  suppressed: "Suppressed",
  failed: "Needs attention",
} as const;
export type VisitNotice = {
  id: string;
  kind: keyof typeof noticeKindLabels;
  channel: "in_app" | "email";
  status: keyof typeof deliveryLabels;
  visit_at: string;
  due_at: string;
  updated_at: string;
};
export type PaymentReview = {
  id: string;
  reason: "late_payment" | "previous_attempt";
  reviewed_at: string | null;
  provider_reference: string | null;
};

export const paymentMethodLabels: Record<PaymentMethod, string> = {
  clinic: "Pay at clinic",
  ecocash: "EcoCash",
  onemoney: "OneMoney",
};
export const paymentStatusLabels: Record<PaymentStatus, string> = {
  due: "Due at clinic",
  void: "Voided",
  pending: "Pending",
  paid: "Paid",
  failed: "Failed",
  refunded: "Refunded",
};
export const testScenarioLabels: Record<TestScenario, string> = {
  success: "Successful payment",
  delayed: "Delayed success",
  cancelled: "Wallet cancellation",
  insufficient: "Insufficient balance",
};
export type Actor = {
  workspace: string;
  account: string;
  name: string;
  role: Role;
  demo: boolean;
};
export type Visit = {
  reference: string;
  status: keyof typeof appointmentStatusLabels;
  hold_until: string | null;
  revision: number;
  notices: VisitNotice[];
  reviews: PaymentReview[];
  patient: string;
  doctor: string;
  clinic: string;
  visit: string;
  minutes: number;
  amount_cents: number;
  currency: string;
  payment: PaymentStatus;
  payment_method: PaymentMethod;
  payment_mode: "clinic" | Exclude<WalletMode, "unavailable">;
  payment_attempt: string | null;
  starts_at: string;
  created_at: string;
  slot_id: string;
};
export type Slot = {
  id: string;
  visit_type_id: string;
  starts_at: string;
  state: "open" | "booked" | "blocked";
};
export type Service = {
  doctor: string;
  speciality: string;
  clinic: string;
  city: string;
  visit: string;
  minutes: number;
  fee_cents: number;
  currency: string;
};
export type DoctorProfile = Service & {
  slug: string;
  doctor_id: string;
  visit_type_id: string;
  discipline: string;
  biography: string;
  qualifications: string;
  languages: string[];
  portrait: string | null;
  next_open: string | null;
};
export type Workspace = {
  actor: Actor;
  visits: Visit[];
  slots: Slot[];
  service: Service;
};
export const roleHome: Record<Role, string> = {
  patient: "/",
  doctor: "/doctor/schedule",
  admin: "/admin/appointments",
};
export function clinicDate(value: string, options: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Harare",
    ...options,
  }).format(new Date(value));
}
export const dayKey = (value: string) =>
  clinicDate(value, { day: "2-digit", month: "short", year: "numeric" });
export const timeLabel = (value: string) =>
  clinicDate(value, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
export const visitTime = (value: string) =>
  dayKey(value) + " · " + timeLabel(value) + " CAT";
export const money = (cents: number) =>
  "US$" + (cents / 100).toLocaleString("en-US", { maximumFractionDigits: 2 });
export function paymentSummary(visit: Pick<Visit, "payment_method" | "payment">) {
  if (visit.payment_method === "clinic") {
    if (visit.payment === "void") return "No payment is due at the clinic.";
    if (visit.payment === "due") return "Pay at the clinic when you arrive.";
    return "Clinic payment · " + paymentStatusLabels[visit.payment] + ".";
  }
  return paymentMethodLabels[visit.payment_method] + " test payment · " + paymentStatusLabels[visit.payment] + ".";
}
