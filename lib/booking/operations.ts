import { createHash } from "node:crypto";
import type { PoolClient } from "pg";
import { transaction } from "./clinic-database";
import type { Actor } from "./types";

export class BookingError extends Error {}
export class SlotUnavailable extends BookingError {}
export async function appointmentOperation(
  actor: Actor,
  key: string | undefined,
  inputs: unknown[],
  mutate: (client: PoolClient) => Promise<string>,
) {
  if (
    key !== undefined &&
    (typeof key !== "string" ||
      !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(
        key,
      ))
  )
    throw new BookingError("Reopen the form and try again.");
  return transaction(async (client) => {
    const active = await client.query(
      "SELECT 1 FROM accounts WHERE workspace_id=$1 AND id=$2 AND role=$3 AND disabled_at IS NULL FOR SHARE",
      [actor.workspace, actor.account, actor.role],
    );
    if (!active.rowCount)
      throw new BookingError("This account no longer has access.");
    if (actor.role === "receptionist") {
      // The active-account row above is already locked. Lock the assignment
      // itself so a branch change cannot race a visit mutation. The joined
      // reception_scope view stays read-only for restricted clinic logins.
      const assigned = await client.query(
        "SELECT clinic_id FROM reception_assignments WHERE workspace_id=$1 AND account_id=$2 FOR SHARE",
        [actor.workspace, actor.account],
      );
      if (!assigned.rowCount)
        throw new BookingError("Reception access is unavailable.");
    }
    const fingerprint = createHash("sha256")
      .update(JSON.stringify(inputs))
      .digest("hex");
    if (key) {
      await client.query(
        "SELECT pg_advisory_xact_lock(hashtextextended($1,0))",
        [[actor.workspace, actor.account, key.toLowerCase()].join("/")],
      );
      const { rows } = await client.query(
        `SELECT o.fingerprint,o.reference,($4<>'receptionist' OR EXISTS (SELECT 1 FROM appointments a JOIN schedule_slots s ON s.id=a.slot_id JOIN doctors d ON (d.workspace_id,d.id)=(s.workspace_id,s.doctor_id) JOIN reception_scope r ON (r.workspace_id,r.clinic_id)=(d.workspace_id,d.clinic_id) WHERE a.workspace_id=o.workspace_id AND a.reference=o.reference AND r.account_id=$2)) AS allowed FROM appointment_operations o WHERE o.workspace_id=$1 AND o.account_id=$2 AND o.operation_key=$3`,
        [actor.workspace, actor.account, key, actor.role],
      );
      if (rows.length) {
        if (!rows[0].allowed)
          throw new BookingError(
            "This appointment is outside your reception access.",
          );
        if (rows[0].fingerprint !== fingerprint)
          throw new BookingError(
            "These details changed. Review the appointment again.",
          );
        return String(rows[0].reference);
      }
    }
    await client.query("SELECT set_config('medbook.change_actor',$1,true)", [
      actor.account,
    ]);
    const reference = await mutate(client);
    if (key)
      await client.query(
        "INSERT INTO appointment_operations(workspace_id,account_id,operation_key,fingerprint,reference) VALUES ($1,$2,$3,$4,$5)",
        [actor.workspace, actor.account, key, fingerprint, reference],
      );
    return reference;
  }).catch((error: unknown) => {
    if (error instanceof Error && (error as { code?: string }).code === "MB001")
      throw new BookingError(error.message);
    if ((error as { code?: string }).code === "23P01")
      throw new SlotUnavailable(
        "That time is already reserved. Please choose another.",
      );
    throw error;
  });
}
