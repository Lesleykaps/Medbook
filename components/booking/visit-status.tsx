import { StatusChip, type Tone } from "@/components/ui/foundations";
import {
  appointmentStatusLabels,
  paymentStatusLabels,
  type Visit,
} from "@/lib/booking/types";

export const visitTones = {
  pending_review: "warning",
  declined: "danger",
  request_expired: "neutral",
  confirmed: "success",
  checked_in: "info",
  completed: "success",
  no_show: "warning",
  awaiting_payment: "warning",
  expired: "warning",
  cancelled: "danger",
} as const satisfies Record<Visit["status"], Tone>;

const paymentTones = {
  not_due: "neutral",
  due: "neutral",
  void: "neutral",
  pending: "warning",
  paid: "success",
  failed: "danger",
  refunded: "info",
} as const satisfies Record<Visit["payment"], Tone>;

const labels = { ...appointmentStatusLabels, ...paymentStatusLabels };
const tones = { ...visitTones, ...paymentTones };

export function VisitStatus({ value }: { value: keyof typeof labels }) {
  return <StatusChip tone={tones[value]}>{labels[value]}</StatusChip>;
}
