import { dayKey } from "./types";
export const languages = ["English", "Shona", "Ndebele"] as const;
export const requestKinds = {
  access: "Access my data",
  correction: "Correct my data",
  export: "Export a copy",
  deletion: "Request deletion",
} as const;
export type RequestKind = keyof typeof requestKinds;
export const requestStates = {
  received: "Received",
  reviewing: "Under review",
  closed: "Closed",
} as const;
export type RequestState = keyof typeof requestStates;
export type DataRequest = {
  id: string;
  kind: RequestKind;
  state: RequestState;
  created_at: string;
  updated_at: string;
  patient?: string;
  revision: number;
  hold_reason: keyof typeof import('./retention').retentionReasons | null;
  review_on: string | null;
  outcome: keyof typeof import('./retention').requestOutcomes | null;
};
export type PatientPreferences = {
  email: string | null;
  verified: boolean;
  phone: string;
  language: string;
  email_by_default: boolean;
  revision: number;
  guest: boolean;
};
export function patientPhone(raw: string) {
  const clean = raw.trim().replace(/[\s()-]/g, "");
  if (!clean) return "";
  const local = clean.replace(/^(?:\+263|00263|0)/, "");
  if (!/^(?:\+263|00263|0)[1-9]\d{7,8}$/.test(clean)) return null;
  return "+263" + local;
}
export const isUpcomingVisit = (
  v: { status: string; starts_at: string },
  asOf: string,
) =>
  (v.status === "checked_in" && dayKey(v.starts_at) === dayKey(asOf)) ||
  ((v.status === "confirmed" || v.status === "awaiting_payment" || v.status === "pending_review") &&
    v.starts_at > asOf);
