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
  const rows = await deskMessages(actor, true);
  return (
    <div className="desk-page">
      <header className="desk-heading">
        <div>
          <h1>Booking emails</h1>
          <p>
            See delivery updates and follow up through the clinic’s approved channel.
            Delivered means the recipient’s mail server accepted the email, not that the patient read it.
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
                      : r.status === "delivered"
                        ? "success"
                        : r.status === "failed"
                        ? "warning"
                        : "info"
                  }
                >
                  {r.status === "delivered"
                    ? "Delivered"
                    : r.handled
                    ? "Followed up"
                    : r.escalated
                      ? "With clinic admin"
                      : r.status === "failed"
                        ? "Delivery failed"
                        : r.status === "accepted"
                          ? "Accepted · awaiting receipt"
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
              {r.status === "failed" && (r.handled || r.escalated) && <p>Delivery failed</p>}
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
            Recent delivery confirmations and emails that need follow-up appear here.
          </p>
        </div>
      )}
    </div>
  );
}
