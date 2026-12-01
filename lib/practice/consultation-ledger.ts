import { db } from "@/lib/booking/clinic-database";
import { BookingError } from "@/lib/booking/operations";
import type { Actor } from "@/lib/booking/types";
export const ledgerEnabled = () =>
  process.env.MEDBOOK_CONSULTATION_LEDGER === "1";
export function decimalCents(raw: string) {
  if (!/^\d{1,7}(?:\.\d{1,2})?$/.test(raw))
    throw new BookingError(
      "Enter a positive amount with at most two decimal places.",
    );
  const [whole, part = ""] = raw.split(".");
  const cents = Number(whole) * 100 + Number(part.padEnd(2, "0"));
  if (!cents) throw new BookingError("Enter an amount greater than zero.");
  return cents;
}
export async function recordConsultationEntry(
  actor: Actor,
  reference: string,
  key: string,
  kind: string,
  raw: string,
  reason: string,
) {
  if (!ledgerEnabled() || !["admin", "receptionist"].includes(actor.role))
    throw new BookingError("Clinic payment recording is unavailable.");
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(key))
    throw new BookingError("Reopen this visit before recording a payment.");
  const cents = decimalCents(raw);
  try {
    const { rows } = await db().query<{ id: string }>(
      "SELECT medbook_record_consultation_entry($1,$2,$3,$4,$5) id",
      [reference, key, kind, cents, reason],
    );
    return rows[0].id;
  } catch (error) {
    if (
      error &&
      typeof error === "object" &&
      "code" in error &&
      ["P0001", "42501"].includes(String(error.code))
    )
      throw new BookingError(
        "Check the remaining balance, appointment status and your access to this clinic.",
      );
    throw error;
  }
}
export async function consultationStatement(actor: Actor, reference: string) {
  if (
    !ledgerEnabled() ||
    !["patient", "admin", "receptionist"].includes(actor.role)
  )
    return [];
  const { rows } = await db().query<{
    id: string;
    kind: "collection" | "refund";
    cents: number;
    currency: string;
    recorded_at: Date;
  }>(
    "SELECT id,kind,cents,currency,recorded_at FROM consultation_entries WHERE workspace_id=$1 AND reference=$2 ORDER BY recorded_at,id",
    [actor.workspace, reference],
  );
  return rows;
}
