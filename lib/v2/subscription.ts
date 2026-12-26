import type { PoolClient } from "pg";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { sessionUser } from "./auth";
import { requireAdmin } from "./verification";
import { removePaymentProof, storePaymentProof } from "./payment-proof";
import { enqueueEmail } from "./email-outbox";

export type Subscription = { status: string; trial_started_at: Date | null; trial_ends_at: Date | null;
  period_ends_at: Date | null; cancel_at_period_end: boolean; updated_at: Date };
export function remainingTrialDays(subscription: Subscription | null) {
  return subscription?.status === "trial_active" && subscription.trial_ends_at
    ? Math.max(0,Math.ceil((subscription.trial_ends_at.getTime()-Date.now())/86400000)) : null;
}
export class SubscriptionError extends Error { constructor(public code: "denied" | "unavailable" | "conflict" | "invalid" | "mfa" | "proof_pending") { super(code); } }

export async function reconcileSubscriptions(c: PoolClient, asOf = new Date(), onlyPractitioners?: string[]) {
  if (Number.isNaN(asOf.getTime())) throw new SubscriptionError("invalid");
  const ended = await c.query<{ practitioner_id: string; status: string }>(`
    UPDATE medbook_v2.subscriptions SET status=CASE WHEN cancel_at_period_end THEN 'cancelled' ELSE 'expired' END,
      updated_at=$1 WHERE status='trial_active' AND trial_ends_at<=$1
      AND ($2::uuid[] IS NULL OR practitioner_id=ANY($2))
    RETURNING practitioner_id,status`,[asOf,onlyPractitioners ?? null]);
  const overdue = await c.query<{ practitioner_id: string; status: string }>(`
    UPDATE medbook_v2.subscriptions SET status=CASE WHEN cancel_at_period_end THEN 'cancelled' ELSE 'past_due' END,
      updated_at=$1 WHERE status='active' AND period_ends_at<=$1
      AND ($2::uuid[] IS NULL OR practitioner_id=ANY($2))
    RETURNING practitioner_id,status`,[asOf,onlyPractitioners ?? null]);
  for (const item of [...ended.rows,...overdue.rows]) await c.query(
    "INSERT INTO medbook_v2.subscription_events(practitioner_id,kind) VALUES($1,$2)",[item.practitioner_id,item.status]);
  await c.query(`INSERT INTO medbook_v2.subscription_invoices(invoice_number,practitioner_id,cycle_key,amount_minor,currency)
    SELECT 'MBI-'||upper(left(replace(gen_random_uuid()::text,'-',''),16)),s.practitioner_id,
      CASE WHEN s.status IN ('trial_active','expired') THEN s.trial_ends_at ELSE s.period_ends_at END,4000,'USD'
    FROM medbook_v2.subscriptions s WHERE NOT s.cancel_at_period_end
      AND ($2::uuid[] IS NULL OR s.practitioner_id=ANY($2))
      AND s.status IN ('trial_active','active','expired','past_due')
      AND CASE WHEN s.status IN ('trial_active','expired') THEN s.trial_ends_at ELSE s.period_ends_at END <= $1::timestamptz+interval '7 days'
    ON CONFLICT(practitioner_id,cycle_key) DO NOTHING`,[asOf,onlyPractitioners ?? null]);
  const notices = await c.query<{id:string;practitioner_id:string;kind:string;cycle_key:Date}>(`INSERT INTO medbook_v2.billing_notifications(practitioner_id,kind,cycle_key)
    SELECT s.practitioner_id,v.kind,v.cycle_key FROM medbook_v2.subscriptions s
    CROSS JOIN LATERAL (SELECT CASE WHEN s.status IN ('trial_active','expired') THEN s.trial_ends_at ELSE s.period_ends_at END AS cycle_key,
      CASE WHEN s.status IN ('expired','past_due') THEN 'entitlement_expired'
        WHEN s.cancel_at_period_end THEN 'cancellation_due'
        WHEN CASE WHEN s.status='trial_active' THEN s.trial_ends_at ELSE s.period_ends_at END <= $1::timestamptz+interval '1 day' THEN 'due_tomorrow'
        ELSE 'due_soon' END AS kind) v
    WHERE s.status IN ('trial_active','active','expired','past_due') AND v.cycle_key<=$1::timestamptz+interval '7 days'
      AND ($2::uuid[] IS NULL OR s.practitioner_id=ANY($2))
    ON CONFLICT(practitioner_id,kind,cycle_key) DO NOTHING RETURNING id,practitioner_id,kind,cycle_key`,[asOf,onlyPractitioners ?? null]);
  for (const notice of notices.rows) {
    const owner = await c.query<{email:string}>(`SELECT u.email FROM medbook_v2.practitioner_workspaces w
      JOIN medbook_v2.users u ON u.id=w.owner_user_id WHERE w.id=$1`,[notice.practitioner_id]);
    await enqueueEmail(c,"billing",notice.id,owner.rows[0].email,"MedBook Pro subscription update",
      `Your MedBook Pro subscription has a ${notice.kind.replaceAll("_"," ")} notice for ${notice.cycle_key.toISOString().slice(0,10)}. Sign in to review your subscription and invoice.`);
  }
  return ended.rows.length + overdue.rows.length;
}

export async function subscriptionForPractitioner(c: PoolClient, token: string) {
  const user = await sessionUser(c,token);
  if (!user?.practitioner) throw new SubscriptionError("denied");
  const result = await c.query<Subscription>(`SELECT s.status,s.trial_started_at,s.trial_ends_at,
    s.period_ends_at,s.cancel_at_period_end,s.updated_at FROM medbook_v2.subscriptions s
    JOIN medbook_v2.practitioner_workspaces p ON p.id=s.practitioner_id WHERE p.owner_user_id=$1`,[user.id]);
  return { user, subscription: result.rows[0] ?? null };
}

export async function scheduleSubscriptionCancellation(c: PoolClient, token: string, cancel: boolean) {
  const { user, subscription } = await subscriptionForPractitioner(c,token);
  if (!subscription || !["trial_active","active"].includes(subscription.status)) throw new SubscriptionError("unavailable");
  const result = await c.query<{ practitioner_id: string }>(`UPDATE medbook_v2.subscriptions s SET
    cancel_at_period_end=$2,updated_at=now() FROM medbook_v2.practitioner_workspaces p
    WHERE s.practitioner_id=p.id AND p.owner_user_id=$1 AND s.status IN ('trial_active','active')
      AND ((s.status='trial_active' AND s.trial_ends_at>now()) OR (s.status='active' AND s.period_ends_at>now()))
    RETURNING s.practitioner_id`,[user.id,cancel]);
  if (!result.rowCount) throw new SubscriptionError("unavailable");
  await c.query("INSERT INTO medbook_v2.subscription_events(practitioner_id,actor_user_id,kind) VALUES($1,$2,$3)",
    [result.rows[0].practitioner_id,user.id,cancel ? "cancellation_scheduled" : "cancellation_removed"]);
}

export async function practitionerBilling(c: PoolClient, token: string) {
  const { user, subscription } = await subscriptionForPractitioner(c,token);
  const workspace = await c.query<{ id: string }>("SELECT id FROM medbook_v2.practitioner_workspaces WHERE owner_user_id=$1",[user.id]);
  const id = workspace.rows[0].id;
  const invoices = (await c.query<{ id: string; invoice_number: string; status: string; issued_at: Date; cycle_key: Date; amount_minor: number; currency: string }>(
    "SELECT id,invoice_number,status,issued_at,cycle_key,amount_minor,currency FROM medbook_v2.subscription_invoices WHERE practitioner_id=$1 ORDER BY cycle_key DESC LIMIT 24",[id])).rows;
  const payments = (await c.query<{ id: string; invoice_id: string; payment_reference: string; status: string; submitted_at: Date; review_note: string | null }>(
    `SELECT p.id,p.invoice_id,p.payment_reference,p.status,p.submitted_at,p.review_note
     FROM medbook_v2.payment_submissions p JOIN medbook_v2.subscription_invoices i ON i.id=p.invoice_id
     WHERE i.practitioner_id=$1 ORDER BY p.submitted_at DESC LIMIT 24`,[id])).rows;
  const receipts = (await c.query<{ id: string; invoice_id: string; receipt_number: string; issued_at: Date; period_starts_at: Date; period_ends_at: Date }>(
    `SELECT r.id,r.invoice_id,r.receipt_number,r.issued_at,r.period_starts_at,r.period_ends_at
     FROM medbook_v2.subscription_receipts r JOIN medbook_v2.subscription_invoices i ON i.id=r.invoice_id
     WHERE i.practitioner_id=$1 ORDER BY r.issued_at DESC LIMIT 24`,[id])).rows;
  const notices = (await c.query<{ id: string; kind: string; created_at: Date }>(
    "SELECT id,kind,created_at FROM medbook_v2.billing_notifications WHERE practitioner_id=$1 ORDER BY created_at DESC LIMIT 20",[id])).rows;
  const instructions = (await c.query<{ payment_instructions: string }>("SELECT payment_instructions FROM medbook_v2.billing_settings WHERE id=true")).rows[0]?.payment_instructions ?? null;
  return { user,subscription,invoices,payments,receipts,notices,instructions };
}

const paymentInput = z.object({ invoiceId: z.uuid(), reference: z.string().trim().min(6).max(120), note: z.string().trim().max(1000).optional() });
export async function submitPayment(c: PoolClient, token: string, input: z.input<typeof paymentInput>, proof?: File) {
  const data = paymentInput.parse(input);
  const { user } = await subscriptionForPractitioner(c,token);
  const invoice = await c.query<{ id: string }>(`SELECT i.id FROM medbook_v2.subscription_invoices i
    JOIN medbook_v2.practitioner_workspaces w ON w.id=i.practitioner_id
    JOIN medbook_v2.subscriptions s ON s.practitioner_id=w.id
    WHERE i.id=$1 AND w.owner_user_id=$2 AND i.status='outstanding' AND NOT s.cancel_at_period_end
    FOR UPDATE OF i`,[data.invoiceId,user.id]);
  if (!invoice.rowCount) throw new SubscriptionError("denied");
  const configured = await c.query("SELECT 1 FROM medbook_v2.billing_settings WHERE id=true");
  if (!configured.rowCount) throw new SubscriptionError("unavailable");
  const pending = await c.query("SELECT 1 FROM medbook_v2.payment_submissions WHERE invoice_id=$1 AND status='submitted'",[data.invoiceId]);
  if (pending.rowCount) throw new SubscriptionError("conflict");
  const result = await c.query<{ id: string }>(`INSERT INTO medbook_v2.payment_submissions(invoice_id,payment_reference,note)
    VALUES($1,$2,$3) RETURNING id`,[data.invoiceId,data.reference,data.note || null]);
  let storageKey: string | undefined;
  try {
    if (proof) {
      const saved = await storePaymentProof(proof,result.rows[0].id);
      storageKey = saved.storageKey;
      await c.query(`UPDATE medbook_v2.payment_submissions SET proof_storage_key=$2,proof_filename=$3,
        proof_mime_type=$4,proof_size_bytes=$5,proof_scan_status=$6 WHERE id=$1`,
        [result.rows[0].id,saved.storageKey,saved.filename,saved.mimeType,saved.size,saved.scanStatus]);
    }
    await c.query("INSERT INTO medbook_v2.audit_events(actor_user_id,action,subject_type,subject_id) VALUES($1,'billing.payment_submitted','payment_submission',$2)",[user.id,result.rows[0].id]);
  } catch (error) { if (storageKey) await removePaymentProof(storageKey); throw error; }
  return result.rows[0].id;
}

const reviewInput = z.object({ submissionId: z.uuid(), decision: z.enum(["approved","rejected"]), note: z.string().trim().min(10).max(1000), verifiedExternally: z.boolean() });
export async function reviewPayment(c: PoolClient, token: string, input: z.input<typeof reviewInput>, asOf = new Date()) {
  const adminId = await requireAdmin(c,token,"finance");
  const data = reviewInput.parse(input);
  if (data.decision === "approved" && !data.verifiedExternally) throw new SubscriptionError("invalid");
  const result = await c.query<{ invoice_id: string; practitioner_id: string; cycle_key: Date; amount_minor: number; currency: string }>(`
    SELECT i.id AS invoice_id,i.practitioner_id,i.cycle_key,i.amount_minor,i.currency
    FROM medbook_v2.payment_submissions p JOIN medbook_v2.subscription_invoices i ON i.id=p.invoice_id
    JOIN medbook_v2.subscriptions s ON s.practitioner_id=i.practitioner_id
    WHERE p.id=$1 AND p.status='submitted' AND i.status='outstanding' AND NOT s.cancel_at_period_end
    FOR UPDATE OF i,p`,[data.submissionId]);
  if (!result.rowCount) throw new SubscriptionError("conflict");
  const invoice = result.rows[0];
  if (data.decision === "approved") {
    const proof = await c.query<{ proof_storage_key: string | null; proof_scan_status: string }>(
      "SELECT proof_storage_key,proof_scan_status FROM medbook_v2.payment_submissions WHERE id=$1", [data.submissionId]);
    if (proof.rows[0]?.proof_storage_key && proof.rows[0].proof_scan_status !== "clean")
      throw new SubscriptionError("proof_pending");
  }
  await c.query(`UPDATE medbook_v2.payment_submissions SET status=$2,reviewed_by=$3,reviewed_at=$4,review_note=$5 WHERE id=$1`,
    [data.submissionId,data.decision,adminId,asOf,data.note]);
  if (data.decision === "approved") {
    const subscription = await c.query<{ period_starts_at: Date; period_ends_at: Date }>(`
      UPDATE medbook_v2.subscriptions s SET status='active',cancel_at_period_end=false,
        period_ends_at=GREATEST($2::timestamptz,COALESCE(s.period_ends_at,s.trial_ends_at,$2::timestamptz)) + interval '1 month',updated_at=$2
      WHERE s.practitioner_id=$1
      RETURNING period_ends_at-interval '1 month' AS period_starts_at,period_ends_at`,[invoice.practitioner_id,asOf]);
    if (!subscription.rowCount) throw new SubscriptionError("conflict");
    await c.query("UPDATE medbook_v2.subscription_invoices SET status='paid',paid_at=$2 WHERE id=$1",[invoice.invoice_id,asOf]);
    await c.query(`INSERT INTO medbook_v2.subscription_receipts(receipt_number,invoice_id,payment_submission_id,
      period_starts_at,period_ends_at,amount_minor,currency) VALUES($1,$2,$3,$4,$5,$6,$7)`,
      [`MBR-${randomUUID().replaceAll("-","").slice(0,16).toUpperCase()}`,invoice.invoice_id,data.submissionId,
        subscription.rows[0].period_starts_at,subscription.rows[0].period_ends_at,invoice.amount_minor,invoice.currency]);
    await c.query("INSERT INTO medbook_v2.subscription_events(practitioner_id,actor_user_id,kind) VALUES($1,$2,'payment_verified')",[invoice.practitioner_id,adminId]);
  }
  await c.query("INSERT INTO medbook_v2.audit_events(actor_user_id,action,subject_type,subject_id) VALUES($1,$2,'payment_submission',$3)",
    [adminId,`billing.payment_${data.decision}`,data.submissionId]);
  const owner = await c.query<{email:string}>(`SELECT u.email FROM medbook_v2.practitioner_workspaces w
    JOIN medbook_v2.users u ON u.id=w.owner_user_id WHERE w.id=$1`,[invoice.practitioner_id]);
  await enqueueEmail(c,"payment",data.submissionId,owner.rows[0].email,
    data.decision === "approved" ? "MedBook payment verified" : "MedBook payment needs attention",
    `Your submitted MedBook Pro payment was ${data.decision}.${data.note ? `\n\nReview note: ${data.note}` : ""}\n\nSign in to review your subscription.`);
  return data.decision;
}

export async function configureBilling(c: PoolClient, token: string, instructions: string) {
  const adminId = await requireAdmin(c,token,"finance");
  const value = z.string().trim().min(20).max(3000).parse(instructions);
  await c.query(`INSERT INTO medbook_v2.billing_settings(id,payment_instructions,configured_by)
    VALUES(true,$1,$2) ON CONFLICT(id) DO UPDATE SET payment_instructions=$1,configured_by=$2,updated_at=now()`,[value,adminId]);
  await c.query("INSERT INTO medbook_v2.audit_events(actor_user_id,action,subject_type) VALUES($1,'billing.instructions_updated','billing_settings')",[adminId]);
}

export async function financeDashboard(c: PoolClient, token: string) {
  await requireAdmin(c,token,"finance");
  const instructions = (await c.query<{ payment_instructions: string }>("SELECT payment_instructions FROM medbook_v2.billing_settings WHERE id=true")).rows[0]?.payment_instructions ?? null;
  const pending = (await c.query<{ id: string; payment_reference: string; note: string | null; proof_filename: string | null; proof_scan_status: string; submitted_at: Date;
    invoice_number: string; amount_minor: number; public_name: string | null; email: string }>(`
    SELECT p.id,p.payment_reference,p.note,p.proof_filename,p.proof_scan_status,p.submitted_at,i.invoice_number,i.amount_minor,w.public_name,u.email
    FROM medbook_v2.payment_submissions p JOIN medbook_v2.subscription_invoices i ON i.id=p.invoice_id
    JOIN medbook_v2.practitioner_workspaces w ON w.id=i.practitioner_id JOIN medbook_v2.users u ON u.id=w.owner_user_id
    WHERE p.status='submitted' ORDER BY p.submitted_at LIMIT 100`)).rows;
  const rejected = (await c.query<{ id: string; payment_reference: string; reviewed_at: Date | null; review_note: string | null;
    invoice_number: string; public_name: string | null; email: string }>(`
    SELECT p.id,p.payment_reference,p.reviewed_at,p.review_note,i.invoice_number,w.public_name,u.email
    FROM medbook_v2.payment_submissions p JOIN medbook_v2.subscription_invoices i ON i.id=p.invoice_id
    JOIN medbook_v2.practitioner_workspaces w ON w.id=i.practitioner_id JOIN medbook_v2.users u ON u.id=w.owner_user_id
    WHERE p.status='rejected' ORDER BY p.reviewed_at DESC LIMIT 100`)).rows;
  const invoices = (await c.query<{ id: string; invoice_number: string; status: string; amount_minor: number; cycle_key: Date; public_name: string | null }>(`
    SELECT i.id,i.invoice_number,i.status,i.amount_minor,i.cycle_key,w.public_name FROM medbook_v2.subscription_invoices i
    JOIN medbook_v2.practitioner_workspaces w ON w.id=i.practitioner_id ORDER BY i.issued_at DESC LIMIT 100`)).rows;
  const receipts = (await c.query<{ receipt_number: string; invoice_number: string; issued_at: Date; period_starts_at: Date;
    period_ends_at: Date; public_name: string | null }>(`
    SELECT r.receipt_number,i.invoice_number,r.issued_at,r.period_starts_at,r.period_ends_at,w.public_name
    FROM medbook_v2.subscription_receipts r JOIN medbook_v2.subscription_invoices i ON i.id=r.invoice_id
    JOIN medbook_v2.practitioner_workspaces w ON w.id=i.practitioner_id ORDER BY r.issued_at DESC LIMIT 100`)).rows;
  const counts = (await c.query<{ status: string; count: number }>(
    "SELECT status,count(*)::int AS count FROM medbook_v2.subscriptions GROUP BY status")).rows;
  return { instructions,pending,rejected,invoices,receipts,counts };
}

export async function adjustInvoice(c: PoolClient, token: string, id: string, action: "void" | "reopen", note: string) {
  const adminId = await requireAdmin(c,token,"finance");
  const invoiceId = z.uuid().parse(id);
  const decision = z.enum(["void","reopen"]).parse(action);
  const reason = z.string().trim().min(10).max(1000).parse(note);
  const expected = decision==="void" ? "outstanding" : "void";
  const status = decision==="void" ? "void" : "outstanding";
  const result = await c.query<{ practitioner_id: string }>(`
    UPDATE medbook_v2.subscription_invoices i SET status=$3 WHERE i.id=$1 AND i.status=$2
      AND NOT EXISTS(SELECT 1 FROM medbook_v2.payment_submissions p WHERE p.invoice_id=i.id AND p.status IN ('submitted','approved'))
    RETURNING i.practitioner_id`,[invoiceId,expected,status]);
  if (!result.rowCount) throw new SubscriptionError("conflict");
  await c.query("INSERT INTO medbook_v2.subscription_events(practitioner_id,actor_user_id,kind) VALUES($1,$2,$3)",
    [result.rows[0].practitioner_id,adminId,`invoice_${decision}`]);
  await c.query("INSERT INTO medbook_v2.audit_events(actor_user_id,action,subject_type,subject_id,detail) VALUES($1,$2,'subscription_invoice',$3,$4)",
    [adminId,`billing.invoice_${decision}`,invoiceId,reason]);
}

export async function practitionerReceipt(c: PoolClient, token: string, receiptId: string) {
  const { user } = await subscriptionForPractitioner(c,token);
  const id = z.uuid().parse(receiptId);
  const receipt = await c.query<{ receipt_number: string; invoice_number: string; amount_minor: number; currency: string;
    period_starts_at: Date; period_ends_at: Date; issued_at: Date; payment_reference: string; public_name: string | null }>(`
    SELECT r.receipt_number,i.invoice_number,r.amount_minor,r.currency,r.period_starts_at,r.period_ends_at,
      r.issued_at,p.payment_reference,w.public_name FROM medbook_v2.subscription_receipts r
    JOIN medbook_v2.subscription_invoices i ON i.id=r.invoice_id
    JOIN medbook_v2.payment_submissions p ON p.id=r.payment_submission_id
    JOIN medbook_v2.practitioner_workspaces w ON w.id=i.practitioner_id
    WHERE r.id=$1 AND w.owner_user_id=$2`,[id,user.id]);
  if (!receipt.rowCount) throw new SubscriptionError("denied");
  return receipt.rows[0];
}
