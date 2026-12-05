import type { Visit, BookingPolicy } from "./types";
export const sourceLabels = {
  phone: "Phone",
  walk_in: "Walk-in",
  whatsapp: "WhatsApp enquiry",
} as const;
export type BookingSource = keyof typeof sourceLabels;
export const appointmentSourceLabels = { ...sourceLabels, online: "Online via MedBook" } as const;
export const reasonLabels = {
  patient_request: "Patient requested the change",
  clinic_schedule: "Clinic schedule changed",
  entry_correction: "Correct a diary entry",
} as const;
export type DeskContact = {
  id: string;
  name: string;
  phone_hint: string | null;
  verified: boolean;
};
export type DeskService = BookingPolicy & {
  slug: string;
  doctor: string;
  visit: string;
  fee: number;
  minutes: number;
};
export type DeskTime = { id: string; at: string };
export type DeskVisit = Pick<
  Visit,
  | "request_deadline"
  | "decline_reason"
  | "reference"
  | "patient"
  | "doctor"
  | "status"
  | "payment"
  | "payment_method"
  | "amount_cents"
  | "revision"
  | "starts_at"
  | "visit"
> & {
  slug: string;
  source: keyof typeof appointmentSourceLabels | null;
  clerk: string | null;
  day: string;
  patient_phone: string | null;
  entered_at: string | null;
};
export type AssistedInput = {
  key: string;
  slot: string;
  service: string;
  expectedBookingPolicy?: string;
  expectedService?: { name: string; minutes: number };
  fee: number;
  source: BookingSource;
  email: boolean;
  patient: string;
  name: string;
  phone: string;
  distinct: boolean;
};
export type DeskCommand =
  "check_in" | "complete" | "no_show" | "cancel" | "move";
const harareDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Africa/Harare",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
export function localDay(date = new Date()) {
  return harareDay.format(date);
}
export function validDay(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T12:00:00Z");
  return (
    Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === value
  );
}
