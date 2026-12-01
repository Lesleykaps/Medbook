import { randomUUID } from "node:crypto";
import { postConsultationPayment } from "@/app/consultation-actions";
import { consultationStatement } from "@/lib/practice/consultation-ledger";
import type { Actor } from "@/lib/booking/types";
import { visitTime } from "@/lib/booking/types";
import { Button, Notice } from "@/components/ui/foundations";
export async function ConsultationStatement({
  actor,
  reference,
  result,
}: {
  actor: Actor;
  reference: string;
  result?: string;
}) {
  const entries = await consultationStatement(actor, reference);
  const canRecord = actor.role === "admin" || actor.role === "receptionist";
  const total = entries.reduce(
    (sum, e) => sum + (e.kind === "collection" ? e.cents : -e.cents),
    0,
  );
  return (
    <section className="portal-panel">
      <h2>Clinic payment record</h2>
      {result === "saved" && <Notice>Payment record saved.</Notice>}
      {result === "check" && (
        <Notice tone="danger">
          Check the amount, balance and appointment status, then try again.
        </Notice>
      )}
      {entries.length ? (
        <>
          <p>
            Net received · {entries[0].currency} {(total / 100).toFixed(2)}
          </p>
          <ol>
            {entries.map((e) => (
              <li key={e.id}>
                {e.kind === "refund" ? "Refund" : "Payment"} · {e.currency}{" "}
                {(e.cents / 100).toFixed(2)} ·{" "}
                {visitTime(e.recorded_at.toISOString())}
                <br />
                <small>Receipt {e.id}</small>
              </li>
            ))}
          </ol>
        </>
      ) : (
        <p>No payments recorded at the clinic.</p>
      )}
      {canRecord &&
        (["collection", "refund"] as const).map((kind) => (
          <details key={kind}>
            <summary>
              {kind === "collection"
                ? "Record money received"
                : "Record a refund"}
            </summary>
            <form action={postConsultationPayment} className="portal-form">
              <input type="hidden" name="key" value={randomUUID()} />
              <input type="hidden" name="reference" value={reference} />
              <input type="hidden" name="kind" value={kind} />
              <label className="portal-field">
                {kind === "collection" ? "Amount received" : "Amount refunded"} (booked currency)
                <input type="text" inputMode="decimal" required name="amount" />
              </label>
              {kind === "collection" ? (
                <input type="hidden" name="reason" value="at_practice" />
              ) : (
                <label className="portal-field">
                  Reason
                  <select name="reason">
                    <option value="returned_payment">Money returned</option>
                    <option value="entry_correction">
                      Correct a recorded entry
                    </option>
                  </select>
                </label>
              )}
              <Button type="submit">
                {kind === "collection" ? "Save payment" : "Save refund"}
              </Button>
            </form>
          </details>
        ))}
    </section>
  );
}
