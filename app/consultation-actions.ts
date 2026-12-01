"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { currentActor } from "@/lib/booking/session";
import { BookingError } from "@/lib/booking/operations";
import { recordConsultationEntry } from "@/lib/practice/consultation-ledger";
export async function postConsultationPayment(form: FormData) {
  const actor = await currentActor();
  const reference = String(form.get("reference"));
  const path =
    (actor.role === "admin" ? "/admin/analytics/" : "/reception/visits/") +
    encodeURIComponent(reference);
  try {
    await recordConsultationEntry(
      actor,
      reference,
      String(form.get("key")),
      String(form.get("kind")),
      String(form.get("amount")),
      String(form.get("reason")),
    );
  } catch (error) {
    if (error instanceof BookingError) redirect(path + "?payment=check");
    throw error;
  }
  revalidatePath("/", "layout");
  redirect(path + "?payment=saved");
}
