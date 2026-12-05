import type { ChangePolicy } from "./change-policy";
export type Role = "patient" | "doctor" | "admin" | "receptionist";
export const walletMethods = ["ecocash", "onemoney"] as const;
export type WalletMethod = (typeof walletMethods)[number];
export type PaymentMethod = "clinic" | WalletMethod;
export type PaymentStatus =
  "not_due" | "due" | "void" | "pending" | "paid" | "failed" | "refunded";
export type WalletMode = "simulator" | "paynow-test" | "unavailable";
export type WalletAvailability = {
  mode: WalletMode;
  methods: readonly WalletMethod[];
};
export type TestScenario = "success" | "delayed" | "cancelled" | "insufficient";
export type BookingMode = "instant" | "request";
export const declineReasons = {
  schedule_conflict: "The practitioner is unavailable at this time.",
  service_unavailable: "The clinic cannot provide this service at this time.",
  contact_clinic: "Please contact the clinic to arrange your visit.",
} as const;
export type BookingPolicy = {
  booking_mode?: BookingMode;
  request_hours?: number;
};
export function bookingPolicyKey(policy: BookingPolicy) {
  return policy.booking_mode === "request"
    ? "request/" + policy.request_hours
    : "instant";
}
export function reviewWindow(hours: number) {
  return hours + (hours === 1 ? " hour" : " hours");
}
export type Checkout = {
  expectedBookingPolicy?: string;
  method: PaymentMethod;
  expectedFeeCents?: number;
  expectedService?: { name: string; minutes: number };
  scenario?: TestScenario;
  email?: string;
  operationKey?: string;
  expectedPolicy?: string;
};
export type EmailMode = "preview" | "resend" | "resend-test";
export const appointmentStatusLabels = {
  pending_review: "Awaiting practitioner review",
  declined: "Request declined",
  request_expired: "Request expired",
  awaiting_payment: "Awaiting payment",
  confirmed: "Confirmed",
  expired: "Hold expired",
  checked_in: "Checked in",
  completed: "Completed",
  no_show: "No-show",
  cancelled: "Cancelled",
} as const;
export const noticeKindLabels = {
  request_received: "Appointment request received",
  request_declined: "Appointment request declined",
  request_expired: "Appointment request expired",
  request_withdrawn: "Appointment request withdrawn",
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
  not_due: "No payment due",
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
export type Visit = ChangePolicy & {
  credential_followup?: boolean;
  request_deadline?: string | null;
  decline_reason?: keyof typeof declineReasons | null;
  reviewed_at?: string | null;
  can_review?: boolean;
  offering_id?: string;
  booking_source: "phone" | "walk_in" | "whatsapp" | "online" | null;
  entered_by: string | null;
  terms_recorded: boolean;
  patient_moves_enabled: boolean;
  contact_phone: string | null;
  contact_language: string | null;
  city: string;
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
  toggleable?: boolean;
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
export type CheckoutService = Omit<Service, "speciality"> & BookingPolicy & {
  slug: string;
};
export type DirectoryProfile = Service &
  BookingPolicy & {
    slug: string;
    clinic_key: string;
    medical_aid?: string[] | null;
    aid_confirmed?: string | null;
    discipline: string;
    biography: string;
    qualifications: string;
    languages: string[];
    portrait: string | null;
    next_open: string | null;
  };
export type DoctorProfile = DirectoryProfile & {
  doctor_id: string;
  visit_type_id: string;
};
export type Workspace = {
  actor: Actor;
  visits: Visit[];
  pending_requests?: Pick<
    Visit,
    "reference" | "patient" | "starts_at" | "request_deadline"
  >[];
  slots: Slot[];
  service: Service;
};
export const roleHome: Record<Role, string> = {
  patient: "/patient",
  doctor: "/doctor/schedule",
  admin: "/admin/appointments",
  receptionist: "/reception",
};
export function clinicDate(value: string | number, options: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Harare",
    ...options,
  }).format(new Date(value));
}
const clinicDay = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Africa/Harare",
  day: "2-digit",
  month: "short",
  year: "numeric",
});
const clinicTime = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Africa/Harare",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
export const dayKey = (value: string | number) => clinicDay.format(new Date(value));
export const timeLabel = (value: string | number) => clinicTime.format(new Date(value));
export const visitTime = (value: string) =>
  dayKey(value) + " · " + timeLabel(value) + " CAT";
export const money = (cents: number) =>
  "US$" +
  (cents / 100).toLocaleString("en-US", {
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  });
export function paymentSummary(
  visit: Pick<Visit, "payment_method" | "payment">,
) {
  if (visit.payment_method === "clinic") {
    if (visit.payment === "not_due")
      return "Pay at the clinic if your request is approved.";
    if (visit.payment === "void") return "No payment is due at the clinic.";
    if (visit.payment === "due") return "Pay at the clinic when you arrive.";
    return "Clinic payment · " + paymentStatusLabels[visit.payment] + ".";
  }
  return (
    paymentMethodLabels[visit.payment_method] +
    " test payment · " +
    paymentStatusLabels[visit.payment] +
    "."
  );
}
