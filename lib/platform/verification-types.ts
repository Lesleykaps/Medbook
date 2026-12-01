export type CredentialKind = "facility" | "provider";
export const caseStatuses = [
  "draft",
  "submitted",
  "under_review",
  "needs_information",
  "approved",
  "rejected",
  "suspended",
  "expired",
] as const;
export type CaseStatus = (typeof caseStatuses)[number];
export const decisionReasons = {
  claim: { assigned_review: "Start registry review" },
  request_information: {
    missing_record: "Registry evidence needed",
    details_incomplete: "Registration details incomplete",
  },
  reject: {
    registration_unconfirmed: "Registration could not be confirmed",
    scope_unconfirmed: "Practice scope could not be confirmed",
  },
  approve: { registry_confirmed: "Registration and scope confirmed" },
  suspend: {
    registration_on_hold: "Registration requires review",
    scope_changed: "Approved scope has changed",
  },
  reinstate: { registry_restored: "Registration and scope reconfirmed" },
} as const;
export type ReviewDecision = keyof typeof decisionReasons;
export type ReviewInput = {
  version: number;
  decision: ReviewDecision;
  reason: string;
  registryRef?: string;
  checkedOn?: string;
  expiresOn?: string;
  confirm?: boolean;
};
export type EvidenceFile = { name: string; type: string; bytes: Uint8Array };
export type CaseInput = {
  kind: CredentialKind;
  clinicId: string;
  doctorId?: string | null;
  regulator: string;
  registration: string;
  scope: string;
  caseId?: string;
  version?: number;
  submit: boolean;
  file?: EvidenceFile;
};
export type CredentialSubject = {
  kind: CredentialKind;
  clinic_id: string;
  doctor_id: string | null;
  label: string;
};
export type CaseItem = CredentialSubject & {
  id: string;
  workspace_id: string;
  facility: string;
  status: CaseStatus;
  version: number;
  regulator: string;
  registration: string;
  scope: string;
  has_draft?: boolean;
  registry_reference: string | null;
  checked_on: string | null;
  expires_at: Date | null;
  submitted_at: Date | null;
  updated_at: Date;
  assigned_name: string | null;
  assigned_id: string | null;
  affected_count: number;
  public_reason: string | null;
  clinic_slug: string | null;
  provider_slug: string | null;
};
export type EvidenceItem = {
  id: string;
  name: string;
  status: "quarantined" | "clean" | "rejected";
  bytes_count: number;
  added_at: Date;
};
export type HistoryItem = {
  id: string;
  action: string;
  reason: string;
  created_at: Date;
  actor: string;
};
export class VerificationError extends Error {}
