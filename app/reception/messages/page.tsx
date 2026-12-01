import Link from "next/link";
import { Inbox } from "lucide-react";
import { StatusChip } from "@/components/ui/foundations";
import { NoticeControls } from "@/components/booking/reception-controls";
import { requireReception } from "@/lib/booking/session";
import { deskMessages } from "@/lib/booking/reception-messages";
import { noticeKindLabels, visitTime } from "@/lib/booking/types";
export const metadata = { title: "Message follow-up | MedBook Pro" };
export default async function Messages() {
  const actor = await requireReception("/reception/messages");
  const rows = await deskMessages(actor);
  return (
    <div className="desk-page">
      <header className="desk-heading">
        <div>
          <h1>Message follow-up</h1>
          <p>
            Check delivery issues before contacting a patient through the
            clinic’s approved channel.
          </p>
        </div>
      </header>
      {rows.length ? (
        <ul className="desk-outbox">
          {rows.map((r) => (
            <li className="desk-card" key={r.id}>
              <div className="desk-split">
                <h2>{noticeKindLabels[r.kind]}</h2>
                <StatusChip
                  tone={
                    r.handled
                      ? "neutral"
                      : r.status === "failed"
                        ? "warning"
                        : "info"
                  }
                >
                  {r.handled
                    ? "Followed up"
                    : r.escalated
                      ? "With clinic admin"
                      : r.status === "failed"
                        ? "Needs follow-up"
                        : r.status === "accepted"
                          ? "Checking delivery"
                          : "Retry in progress"}
                </StatusChip>
              </div>
              <Link
                className="desk-inline"
                href={"/reception/visits/" + r.reference}
                prefetch={false}
              >
                {r.reference}
              </Link>
              <p>
                Email · {visitTime(r.due)} · {r.attempts}{" "}
                {r.attempts === 1 ? "attempt" : "attempts"}
              </p>
              {r.status === "failed" && !r.handled && !r.escalated && (
                <NoticeControls id={r.id} retryable={r.retryable} />
              )}
            </li>
          ))}
        </ul>
      ) : (
        <div className="desk-card desk-message-empty">
          <Inbox aria-hidden="true" />
          <h2>No messages need attention</h2>
          <p>
            Retried and failed appointment emails for your clinic appear here.
          </p>
        </div>
      )}
    </div>
  );
}
