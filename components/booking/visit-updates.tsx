"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Clock3, Mail, MessageSquare } from "lucide-react";
import {
  declineReasons,
  deliveryLabels,
  noticeKindLabels,
  visitTime,
  type Visit,
} from "@/lib/booking/types";

export function BookingUpdatesRefresh({
  visits,
  monitor = false,
}: {
  visits: Visit[];
  monitor?: boolean;
}) {
  const router = useRouter();
  useEffect(() => {
    const deadlines: number[] = [];
    for (const visit of visits) {
      if (visit.status === "pending_review" && visit.request_deadline)
        deadlines.push(
          Math.min(Date.now() + 30_000, Date.parse(visit.request_deadline)),
        );
      if (visit.status === "awaiting_payment" && visit.hold_until)
        deadlines.push(Date.parse(visit.hold_until));
      for (const notice of visit.notices) {
        if (notice.status === "scheduled")
          deadlines.push(Date.parse(notice.due_at));
        if (notice.status === "sending" || notice.status === "accepted")
          deadlines.push(Date.now() + 30_000);
      }
    }
    const refresh = () => {
      if (!document.hidden) router.refresh();
    };
    const interval = monitor ? window.setInterval(refresh, 60_000) : undefined;
    const next = Math.min(...deadlines);
    const timer = Number.isFinite(next)
      ? window.setTimeout(
          refresh,
          Math.min(2_147_000_000, Math.max(10_000, next - Date.now() + 500)),
        )
      : undefined;
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearTimeout(timer);
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [visits, router, monitor]);
  return null;
}

export function HoldNotice({ visit }: { visit: Visit }) {
  if (visit.status === "pending_review" && visit.request_deadline)
    return (
      <p className="visit-hold">
        <Clock3 size={16} aria-hidden="true" />
        <span>
          Awaiting a decision by{" "}
          <strong>{visitTime(visit.request_deadline)}</strong>. This time is
          held until then.
        </span>
      </p>
    );
  if (visit.status === "declined" && visit.decline_reason)
    return <p className="visit-hold">{declineReasons[visit.decline_reason]}</p>;
  if (visit.status === "request_expired")
    return (
      <p className="visit-hold">
        The review window ended before a decision was recorded. The time was
        released.
      </p>
    );
  if (
    visit.status === "cancelled" &&
    visit.request_deadline &&
    !visit.reviewed_at
  )
    return (
      <p className="visit-hold">
        The request was withdrawn and the time was released.
      </p>
    );
  if (visit.status === "awaiting_payment" && visit.hold_until)
    return (
      <p className="visit-hold">
        <Clock3 size={16} aria-hidden="true" />
        <span>
          Held until <strong>{visitTime(visit.hold_until)}</strong>. Payment
          confirms the visit.
        </span>
      </p>
    );
  if (visit.status === "expired")
    return (
      <p className="visit-hold">
        The payment hold expired and this time was released.
      </p>
    );
  return null;
}

export function VisitUpdates({
  visit,
  staff = false,
}: {
  visit: Visit;
  staff?: boolean;
}) {
  const notices = staff
    ? visit.notices
    : visit.notices.filter((notice) => notice.status !== "suppressed");
  if (!notices.length) return null;
  return (
    <details className="visit-updates">
      <summary>{staff ? "Message delivery" : "Appointment updates"}</summary>
      <ul>
        {notices.map((notice) => (
          <li key={notice.id}>
            {notice.channel === "email" ? (
              <Mail size={15} aria-hidden="true" />
            ) : (
              <MessageSquare size={15} aria-hidden="true" />
            )}
            <div>
              <strong>{noticeKindLabels[notice.kind]}</strong>
              <span>{visitTime(notice.visit_at)}</span>
              <small>
                {notice.channel === "email" ? "Email" : "My appointments"} ·{" "}
                {deliveryLabels[notice.status]}
                {notice.status === "scheduled"
                  ? " for " + visitTime(notice.due_at)
                  : " · " + visitTime(notice.updated_at)}
              </small>
            </div>
          </li>
        ))}
      </ul>
    </details>
  );
}
