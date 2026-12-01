"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requirePatientPage } from "@/lib/booking/session";
import { BookingError } from "@/lib/booking/operations";
import { joinWaitlist, leaveWaitlist } from "@/lib/booking/waitlist";

export async function registerInterest(form: FormData) {
  const actor = await requirePatientPage("/appointments");
  try {
    await joinWaitlist(
      actor,
      String(form.get("slug") || ""),
      Number(form.get("days")),
    );
  } catch (err) {
    if (err instanceof BookingError)
      redirect("/appointments?waitlist=unavailable");
    throw err;
  }
  revalidatePath("/appointments");
  redirect("/appointments?waitlist=joined#waitlist");
}
export async function removeInterest(form: FormData) {
  const actor = await requirePatientPage("/appointments");
  await leaveWaitlist(
    actor,
    String(form.get("doctor")),
    String(form.get("service")),
  );
  revalidatePath("/appointments");
  redirect("/appointments?waitlist=left#waitlist");
}
