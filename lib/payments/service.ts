import { randomUUID } from "node:crypto";
import { transaction as serviceTransaction } from "../booking/service-database";
import { db, transaction } from "../booking/clinic-database";
import { book, BookingError } from "../booking/store";
import { paymentMethodLabels, walletMethods } from "../booking/types";
import type {
  Actor,
  Checkout,
  PaymentMethod,
  PaymentStatus,
  TestScenario,
  WalletAvailability,
  WalletMode,
} from "../booking/types";
import {
  initiatePaynow,
  paynowTestConfig,
  paynowTestPhones,
  paynowUsdWallets,
  pollPaynow,
  tracePaynow,
  type PaynowUpdate,
} from "./paynow";
import { localSimulator, settleSimulatedPayments } from "./simulator";

type WalletState = PaynowUpdate["status"];
type Attempt = {
  id: string;
  mode: "paynow-test" | "simulator";
  method: Exclude<PaymentMethod, "clinic">;
  amount_cents: number;
  scenario: TestScenario;
  dispatched_at: Date | null;
  poll_url: string | null;
};

export function walletModeFor(actor: Actor): WalletMode {
  if (process.env.PAYNOW_MODE === "simulator" && localSimulator(actor))
    return "simulator";
  try {
    if (paynowTestConfig()) return "paynow-test";
    return localSimulator(actor) ? "simulator" : "unavailable";
  } catch {
    return "unavailable";
  }
}

export function walletAvailabilityFor(actor: Actor): WalletAvailability {
  const mode = walletModeFor(actor);
  if (mode === "paynow-test") return { mode, methods: paynowUsdWallets() };
  return { mode, methods: mode === "simulator" ? walletMethods : [] };
}

function testScenario(value: TestScenario | undefined): TestScenario {
  const scenario = value === undefined ? "success" : value;
  if (!Object.hasOwn(paynowTestPhones, scenario))
    throw new BookingError("Choose a valid test payment outcome.");
  return scenario;
}

// Both the dashboard and the patient portal use this ownership check before
// requesting a status from Paynow. Only the patient may start a retry.
const visiblePayment = `SELECT p.status, p.current_attempt, p.mode
  FROM payments p JOIN appointments a USING(workspace_id,reference)
  JOIN schedule_slots s ON (s.workspace_id,s.id)=(a.workspace_id,a.slot_id)
  WHERE EXISTS(SELECT FROM accounts u WHERE u.workspace_id=$1 AND u.id=$4 AND u.role=$3 AND u.disabled_at IS NULL) AND p.workspace_id=$1 AND p.reference=$2 AND
    ($3='admin' OR ($3='patient' AND a.patient_id=$4) OR ($3='doctor' AND EXISTS(SELECT FROM doctors d WHERE (d.workspace_id,d.id,d.practitioner_id)=(s.workspace_id,s.doctor_id,$4))))`;

async function readPayment(actor: Actor, reference: string) {
  const { rows } = await db().query<{
    status: PaymentStatus;
    current_attempt: string | null;
    mode: string;
  }>(visiblePayment, [actor.workspace, reference, actor.role, actor.account]);
  if (!rows[0]) throw new BookingError("Payment unavailable.");
  return rows[0];
}

// Serialize provider callbacks and poll results under the same payment lock.
// Never downgrade a final status on a replay. A refund can follow a paid visit.
async function applyUpdate(
  id: string,
  proposed: WalletState,
  {
    binding,
    onlyIfUndispatched,
  }: {
    binding?: {
      amountCents: number;
      pollUrl: string;
      providerReference?: string;
    };
    onlyIfUndispatched?: boolean;
  } = {},
): Promise<boolean> {
  if (!/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(id)) return false;
  try {
    return await (binding ? serviceTransaction : transaction)(async (client) => {
      const { rows } = await client.query(
        `SELECT a.workspace_id,a.reference,a.status,a.provider_reference,a.poll_url,a.dispatched_at,
                p.current_attempt,p.amount_cents
         FROM payment_attempts a JOIN payments p USING(workspace_id,reference)
         JOIN appointments b USING(workspace_id,reference)
         WHERE a.id=$1 AND p.mode='paynow-test' FOR UPDATE OF b,p,a`,
        [id],
      );
      const row = rows[0];
      if (
        !row ||
        (onlyIfUndispatched && row.dispatched_at) ||
        (binding &&
          (binding.amountCents !== row.amount_cents ||
            (row.poll_url && row.poll_url !== binding.pollUrl) ||
            (binding.providerReference &&
              row.provider_reference &&
              row.provider_reference !== binding.providerReference)))
      )
        return false;
      // An initiation rejection must not overwrite a positive
      // signed acknowledgement delivered concurrently by webhook or poll.
      if (
        !binding &&
        proposed === "failed" &&
        (row.poll_url || row.provider_reference)
      )
        return true;
      const status: WalletState =
        row.status === "pending" ||
        (row.status === "failed" &&
          proposed === "paid" &&
          binding?.providerReference) ||
        (row.status === "paid" && proposed === "refunded")
          ? proposed
          : row.status;
      await client.query(
        `UPDATE payment_attempts SET status=$2,poll_url=COALESCE(poll_url,$3),
           provider_reference=COALESCE(provider_reference,$4) WHERE id=$1`,
        [
          id,
          status,
          binding?.pollUrl ?? null,
          binding?.providerReference ?? null,
        ],
      );
      if (row.current_attempt === id && status !== row.status) {
        await client.query(
          "UPDATE payments SET status=$1 WHERE workspace_id=$2 AND reference=$3 AND current_attempt=$4",
          [status, row.workspace_id, row.reference, id],
        );
      } else if (
        row.current_attempt !== id &&
        status === "paid" &&
        binding?.providerReference
      ) {
        await client.query(
          `INSERT INTO payment_reviews(workspace_id,reference,attempt_id,reason)
           VALUES ($1,$2,$3,'previous_attempt') ON CONFLICT (attempt_id) DO NOTHING`,
          [row.workspace_id, row.reference, id],
        );
      }
      return true;
    });
  } catch (error) {
    // Another attempt already owns this provider reference or polling URL.
    if ((error as { code?: string }).code === "23505") return false;
    throw error;
  }
}

/** Call only after the Paynow adapter has verified the signed provider message. */
export function recordPaynowNotification(update: PaynowUpdate) {
  return applyUpdate(update.reference, update.status, { binding: update });
}

async function advanceAttempt(actor: Actor, id: string) {
  const { rows } = await db().query<Attempt>(
    `SELECT a.id,p.mode,p.method,p.amount_cents,a.scenario,a.dispatched_at,a.poll_url
     FROM payment_attempts a JOIN payments p USING(workspace_id,reference)
     WHERE a.workspace_id=$1 AND a.id=$2 AND p.current_attempt=a.id AND a.status='pending'`,
    [actor.workspace, id],
  );
  const attempt = rows[0];
  if (!attempt) return;
  if (attempt.mode === "simulator") {
    if (!localSimulator(actor))
      throw new BookingError("Local payment simulation is unavailable.");
    await settleSimulatedPayments(actor, id);
    return;
  }

  let config;
  try {
    config = paynowTestConfig();
  } catch {
    /* handled below */
  }
  if (!config)
    throw new BookingError("The Paynow test integration is unavailable.");

  if (!attempt.dispatched_at) {
    if (!paynowUsdWallets().includes(attempt.method)) {
      await applyUpdate(id, "failed", { onlyIfUndispatched: true });
      return;
    }
    // Commit the claim before the outbound request. If this process exits after
    // sending the POST, later refreshes recover via merchant trace or callback.
    const claimed = await db().query(
      `UPDATE payment_attempts t SET dispatched_at=now(),last_checked_at=now() FROM appointments b
       WHERE (t.workspace_id,t.reference)=(b.workspace_id,b.reference) AND t.id=$1
       AND t.dispatched_at IS NULL AND t.status='pending' AND (b.status='confirmed'
          OR (b.status='awaiting_payment' AND b.hold_until>clock_timestamp()))`,
      [id],
    );
    if (!claimed.rowCount) {
      await applyUpdate(id, "failed", { onlyIfUndispatched: true });
      return;
    }
    let response;
    try {
      response = await initiatePaynow(config, {
        reference: id,
        amountCents: attempt.amount_cents,
        method: attempt.method,
        phone: paynowTestPhones[attempt.scenario],
      });
    } catch {
      // A dropped, invalid or unsigned reply cannot establish whether the wallet was charged.
      return;
    }
    if (response.kind === "rejected") {
      await applyUpdate(id, "failed");
    } else {
      await applyUpdate(id, "pending", {
        binding: {
          amountCents: attempt.amount_cents,
          pollUrl: response.pollUrl,
        },
      });
    }
    return;
  }

  // Simultaneous dashboards share a short polling lease. An interrupted reader
  // releases it by expiry; signed callbacks can be applied at any time.
  const lease = await db().query(
    `UPDATE payment_attempts SET last_checked_at=now() WHERE id=$1 AND status='pending'
       AND (last_checked_at IS NULL OR last_checked_at <= now()-interval '4 seconds')`,
    [id],
  );
  if (!lease.rowCount) return;
  let update;
  try {
    update = attempt.poll_url
      ? await pollPaynow(config, attempt.poll_url)
      : await tracePaynow(config, id);
  } catch {
    throw new BookingError(
      "Paynow could not confirm the status yet. Check again shortly.",
    );
  }
  if (!update)
    throw new BookingError(
      "Paynow hasn’t found this attempt yet. Your booking is saved. Check again before starting another payment.",
    );
  if (update.reference !== id || !(await recordPaynowNotification(update)))
    throw new BookingError("Paynow could not confirm this payment yet.");
}

export async function bookWithPayment(
  actor: Actor,
  slot: string,
  slug: string,
  checkout: Checkout,
) {
  if (checkout?.method === "clinic")
    return book(
      actor,
      slot,
      slug,
      undefined,
      checkout.email,
      checkout.expectedFeeCents,
      checkout.operationKey,
      checkout.expectedPolicy,
      checkout.expectedService,
      checkout.expectedBookingPolicy,
    );
  if (checkout?.method !== "ecocash" && checkout?.method !== "onemoney")
    throw new BookingError("Choose a payment method.");
  const { mode, methods } = walletAvailabilityFor(actor);
  if (mode === "unavailable")
    throw new BookingError("Test wallet payments are currently unavailable.");
  if (!methods.includes(checkout.method))
    throw new BookingError(
      `${paymentMethodLabels[checkout.method]} is unavailable for USD payments. Choose another method.`,
    );
  const id = randomUUID();
  const reference = await book(
    actor,
    slot,
    slug,
    {
      id,
      method: checkout.method,
      mode,
      scenario: testScenario(checkout.scenario),
    },
    checkout.email,
    checkout.expectedFeeCents,
    checkout.operationKey,
    checkout.expectedPolicy,
    checkout.expectedService,
    checkout.expectedBookingPolicy,
  );
  const persisted = await readPayment(actor, reference);
  if (persisted.current_attempt)
    await advanceAttempt(actor, persisted.current_attempt);
  return reference;
}

export async function refreshWalletPayment(
  actor: Actor,
  reference: string,
  reconcileProvider = true,
): Promise<PaymentStatus> {
  const payment = await readPayment(actor, reference);
  if (
    payment.status !== "pending" ||
    !payment.current_attempt ||
    (payment.mode === "paynow-test" && !reconcileProvider)
  )
    return payment.status;
  await advanceAttempt(actor, payment.current_attempt);
  return (await readPayment(actor, reference)).status;
}

export async function retryWalletPayment(
  actor: Actor,
  reference: string,
  scenario: TestScenario,
  expectedAttemptId: string,
): Promise<void> {
  if (actor.role !== "patient")
    throw new BookingError("Patient access required.");
  const selected = testScenario(scenario);
  const { mode, methods } = walletAvailabilityFor(actor);
  const id = await transaction(async (client) => {
    const { rows } = await client.query(
      `SELECT p.mode,p.method,p.status,p.current_attempt FROM payments p
       JOIN appointments b USING(workspace_id,reference)
       JOIN schedule_slots s ON (s.workspace_id,s.id)=(b.workspace_id,b.slot_id)
       WHERE p.workspace_id=$1 AND p.reference=$2 AND b.patient_id=$3
         AND (b.status='confirmed' OR (b.status='awaiting_payment' AND b.hold_until>clock_timestamp()))
         AND s.starts_at>clock_timestamp() FOR UPDATE OF b,p`,
      [actor.workspace, reference, actor.account],
    );
    const payment = rows[0];
    if (!payment)
      throw new BookingError("This appointment cannot accept a payment retry.");
    if (payment.mode !== mode || !methods.includes(payment.method))
      throw new BookingError("This test wallet is currently unavailable.");
    if (!expectedAttemptId)
      throw new BookingError("Reload this appointment before retrying.");
    if (expectedAttemptId !== payment.current_attempt) return null;
    if (payment.status !== "failed")
      throw new BookingError("Only failed payments can be retried.");
    const replacement = randomUUID();
    await client.query(
      "INSERT INTO payment_attempts(id,workspace_id,reference,scenario) VALUES ($1,$2,$3,$4)",
      [replacement, actor.workspace, reference, selected],
    );
    await client.query(
      "UPDATE payments SET current_attempt=$1,status='pending' WHERE workspace_id=$2 AND reference=$3",
      [replacement, actor.workspace, reference],
    );
    return replacement;
  });
  if (id) await advanceAttempt(actor, id);
}
