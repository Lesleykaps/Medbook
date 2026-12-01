"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { sessionActor } from "@/lib/booking/session";
import { BookingError } from "@/lib/booking/operations";
import { enroll, changeTerm } from "@/lib/billing/subscriptions";
import {
  requestInvoice,
  submitProof,
  verifyPayment,
  withdrawInvoice,
} from "@/lib/billing/ledger";
import { changeSuspension } from "@/lib/billing/read";

export type BillingFeedback = { error?: string; message?: string };
export async function billingChange(
  _previous: BillingFeedback,
  form: FormData,
): Promise<BillingFeedback> {
  const actor = await sessionActor();
  if (!actor) return { error: "Sign in again to continue." };
  const field = (name: string) => String(form.get(name) ?? "").trim();
  const op = field("op"),
    number = field("invoice");
  let to: string | undefined, message: string;
  try {
    if (process.env.MEDBOOK_PLATFORM_ENABLED === "1" && ["verify","suspend","restore"].includes(op))
      throw new BookingError("Sign in to MedBook Admin with your authenticator to review subscription payments.");
    switch (op) {
      case "enroll":
        await enroll(actor, field("billing_name"));
        message = "Your Clinic trial has started.";
        break;
      case "invoice":
        to =
          "/practice/billing/invoices/" +
          (await requestInvoice(
            actor,
            field("plan"),
            field("key"),
            form.has("confirm"),
          ));
        message = "Invoice issued.";
        break;
      case "proof": {
        const status = await submitProof(
          actor,
          number,
          field("method"),
          {
            reference: field("reference"),
            amount: field("amount"),
            currency: field("currency"),
          },
          field("key"),
        );
        message =
          status === "exception"
            ? "The amount or currency needs correction. Your invoice is still open."
            : "Payment details submitted for independent verification.";
        break;
      }
      case "verify": {
        const status = await verifyPayment(
          actor,
          field("workspace"),
          number,
          field("proof"),
          {
            reference: field("reference"),
            amount: field("amount"),
            currency: field("currency"),
            method: field("method"),
          },
        );
        message =
          status === "verified"
            ? "Payment verified. A receipt is available to the practice."
            : status === "settled_discrepancy"
              ? "Finance recorded a discrepancy against the earlier settlement. The original receipt is available for review."
              : "Payment details differed. The submission was flagged and the invoice remains open.";
        break;
      }
      case "withdraw":
        if (!form.has("confirm"))
          throw new BookingError("Confirm the invoice withdrawal.");
        await withdrawInvoice(actor, number);
        message = "Invoice withdrawn.";
        break;
      case "basic":
      case "cancel":
      case "resume":
        await changeTerm(
          actor,
          op,
          Number(field("revision")),
          form.has("confirm"),
        );
        message = "Subscription updated.";
        break;
      case "suspend":
      case "restore":
        if (!form.has("confirm"))
          throw new BookingError("Confirm the account change.");
        await changeSuspension(
          actor,
          field("workspace"),
          op === "suspend",
          Number(field("revision")),
          field("reason"),
        );
        message = "Subscription status updated.";
        break;
      default:
        throw new BookingError("Choose a billing action.");
    }
  } catch (e) {
    if (e instanceof BookingError) return { error: e.message };
    throw e;
  }
  revalidatePath("/practice/billing");
  revalidatePath("/finance/subscriptions");
  if (/^INV-\d+$/.test(number))
    revalidatePath("/practice/billing/invoices/" + number);
  if (to) redirect(to);
  return { message };
}
