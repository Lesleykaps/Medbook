import { db } from "../booking/clinic-database";
import type { Actor } from "../booking/types";

export function localSimulator(actor: Actor) {
  return actor.demo && process.env.MEDBOOK_LOCAL_PREVIEW === "1";
}

// The database clock makes simulated outcomes durable across restarts. Only
// due attempts visible to this actor advance, including in a dashboard list.
export async function settleSimulatedPayments(
  actor: Actor,
  attemptId?: string,
) {
  if (!localSimulator(actor)) return;
  await db().query(
    "SELECT medbook_settle_simulator($1,$2,$3,$4)",
    [actor.workspace, actor.role, actor.account, attemptId ?? null],
  );
}
