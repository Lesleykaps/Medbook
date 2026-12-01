"use client";

import { useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/foundations";
import { useRouter } from "next/navigation";
import { reviewBookingRequest } from "@/app/booking-actions";
import { declineReasons, type Visit } from "@/lib/booking/types";

export function RequestDecision({ visit }: { visit: Visit }) {
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const operation = useRef<{ choice: string; key: string } | null>(null);
  const router = useRouter();

  function decide(decision: "approve" | "decline") {
    if (pending || (decision === "decline" && !reason)) return;
    const choice = decision + (decision === "decline" ? reason : "");
    if (operation.current?.choice !== choice)
      operation.current = { choice, key: crypto.randomUUID() };
    const key = operation.current.key;
    setError("");
    start(async () => {
      try {
        const result = await reviewBookingRequest(
          visit.reference,
          visit.revision,
          decision,
          decision === "decline" ? reason : null,
          key,
        );
        if (result.signIn) return router.push(result.signIn);
        if (result.error) setError(result.error);
        else
          document
            .getElementById("appointment-details")
            ?.focus({ preventScroll: true });
        router.refresh();
      } catch {
        setError(
          "The connection was interrupted. Check the request before trying again.",
        );
      }
    });
  }

  return (
    <section className="request-decision" aria-label="Practitioner decision">
      <h3>Review request</h3>
      {declining ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            decide("decline");
          }}
        >
          <label>
            Reason shared with the patient
            <select
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              disabled={pending}
            >
              <option value="">Choose a reason</option>
              {Object.entries(declineReasons).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <div className="request-actions">
            <Button type="submit" disabled={pending || !reason}>
              {pending ? "Saving…" : "Confirm decline"}
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={pending}
              onClick={() => setDeclining(false)}
            >
              Back
            </Button>
          </div>
        </form>
      ) : (
        <div className="request-actions">
          <Button
            type="button"
            disabled={pending || visit.credential_followup}
            onClick={() => decide("approve")}
          >
            {pending ? "Saving…" : "Approve request"}
          </Button>
          <Button
            type="button"
            variant="secondary"
            disabled={pending}
            onClick={() => setDeclining(true)}
          >
            Decline request
          </Button>
        </div>
      )}
      {visit.credential_followup && (
        <p>
          Approval is paused while the clinic reviews this service’s
          credentials.
        </p>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
