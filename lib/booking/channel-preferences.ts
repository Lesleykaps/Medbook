import { db } from "./clinic-database";
import type { Actor } from "./types";
import { BookingError } from "./operations";
export function channelsEnabled(actor: Actor) {
  return (
    (process.env.MEDBOOK_LOCAL_PREVIEW === "1" &&
      !process.env.VERCEL &&
      process.env.MEDBOOK_CHANNEL_CONSENT === "review") ||
    (process.env.MEDBOOK_CHANNEL_CONSENT === "approved" &&
      actor.workspace === process.env.MEDBOOK_MOBILE_WORKSPACE)
  );
}
export async function channelPermissions(actor: Actor) {
  if (!channelsEnabled(actor) || actor.role !== "patient") return [];
  return (
    await db().query<{
      channel: string;
      state: string;
      phone: string | null;
      version: string;
      current: boolean;
    }>(
      `SELECT c.channel,c.state,c.phone,c.version,c.channel='marketing' OR c.phone=p.phone AS current FROM patient_channel_permissions c
    LEFT JOIN patient_preferences p USING(workspace_id,account_id) WHERE c.workspace_id=$1 AND c.account_id=$2`,
      [actor.workspace, actor.account],
    )
  ).rows;
}
export async function channelConsent(
  actor: Actor,
  target: string,
  channel: string,
  action: string,
  expectedPhone: string | null = null,
) {
  if (!channelsEnabled(actor) || !["patient", "admin"].includes(actor.role))
    throw new BookingError("Channel settings unavailable.");
  try {
    await db().query("SELECT medbook_channel_permission($1,$2,$3,$4)", [
      target,
      channel,
      action,
      expectedPhone,
    ]);
  } catch (err) {
    if (
      err &&
      typeof err === "object" &&
      "code" in err &&
      ["P0001", "42501"].includes(String(err.code))
    )
      throw new BookingError(
        "Check your saved phone number and the current permission.",
      );
    throw err;
  }
}
export async function channelDesk(actor: Actor) {
  if (!channelsEnabled(actor) || actor.role !== "admin")
    throw new BookingError("Permission review is unavailable.");
  const [pending, deliveries] = await Promise.all([
    db().query<{
      account_id: string;
      name: string;
      channel: string;
      phone: string;
    }>(
      `SELECT c.account_id,a.name,c.channel,c.phone FROM patient_channel_permissions c JOIN accounts a ON (a.workspace_id,a.id)=(c.workspace_id,c.account_id)
      JOIN patient_preferences p ON (p.workspace_id,p.account_id,p.phone)=(c.workspace_id,c.account_id,c.phone)
      WHERE c.workspace_id=$1 AND c.state='requested' AND a.disabled_at IS NULL ORDER BY c.updated_at LIMIT 100`,
      [actor.workspace],
    ),
    db().query<{ channel: string; state: string; count: number }>(
      `SELECT channel,state,count(*)::int count FROM mobile_deliveries WHERE workspace_id=$1 AND
      attempted_at>=(date_trunc('month',now() AT TIME ZONE 'Africa/Harare') AT TIME ZONE 'Africa/Harare') GROUP BY channel,state ORDER BY 1,2`,
      [actor.workspace],
    ),
  ]);
  return { pending: pending.rows, deliveries: deliveries.rows };
}
