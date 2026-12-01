"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { sessionActor, requireReception } from "@/lib/booking/session";
import { BookingError } from "@/lib/booking/operations";
import {
  assistedBooking,
  deskAction,
  findReceptionPatients,
} from "@/lib/booking/reception";
import type { AssistedInput, DeskCommand } from "@/lib/booking/reception-types";
import {
  followUpNotice,
  finishEscalation,
  saveReminderSettings,
} from "@/lib/booking/reception-messages";
import { signalBookingWorker } from "@/lib/booking/queue";
export async function lookUpPatient(text: string) {
  return findReceptionPatients(await requireReception("/reception/new"), text);
}
export async function confirmAssisted(
  input: AssistedInput,
): Promise<{ error: string } | { reference: string }> {
  const actor = await requireReception("/reception/new");
  try {
    const reference = await assistedBooking(actor, input);
    await signalBookingWorker();
    revalidatePath("/", "layout");
    return { reference };
  } catch (e) {
    if (e instanceof BookingError) return { error: e.message };
    throw e;
  }
}
export type DeskFeedback = { error?: string; saved?: boolean };
const str = (f: FormData, key: string) => String(f.get(key) ?? "");
export async function changeAtDesk(
  _state: DeskFeedback,
  f: FormData,
): Promise<DeskFeedback> {
  const actor = await requireReception();
  const ref = str(f, "reference");
  try {
    await deskAction(
      actor,
      ref,
      Number(f.get("revision")),
      str(f, "command") as DeskCommand,
      str(f, "key"),
      str(f, "slot"),
      str(f, "reason"),
    );
    await signalBookingWorker();
    revalidatePath("/", "layout");
  } catch (e) {
    if (e instanceof BookingError) return { error: e.message };
    throw e;
  }
  redirect("/reception/visits/" + encodeURIComponent(ref) + "?updated=1");
}
export async function handleDelivery(
  _state: DeskFeedback,
  f: FormData,
): Promise<DeskFeedback> {
  const actor = await requireReception("/reception/messages");
  try {
    await followUpNotice(actor, str(f, "notice"), str(f, "action"));
    if (f.get("action") === "retry") await signalBookingWorker();
    revalidatePath("/reception", "layout");
    revalidatePath("/admin/reminders");
    return { saved: true };
  } catch (e) {
    if (e instanceof BookingError) return { error: e.message };
    throw e;
  }
}
export async function setReminderTiming(
  _state: DeskFeedback,
  f: FormData,
): Promise<DeskFeedback> {
  const actor = await sessionActor();
  if (!actor || actor.role !== "admin")
    return { error: "Clinic administrator access required." };
  try {
    await saveReminderSettings(
      actor,
      str(f, "clinic"),
      Number(f.get("revision")),
      f.has("day"),
      f.has("two"),
    );
    revalidatePath("/admin/reminders");
    return { saved: true };
  } catch (e) {
    if (e instanceof BookingError) return { error: e.message };
    throw e;
  }
}

export async function closeEscalatedMessage(
  _state: DeskFeedback,
  f: FormData,
): Promise<DeskFeedback> {
  const actor = await sessionActor();
  if (!actor || actor.role !== "admin")
    return { error: "Clinic administrator access required." };
  try {
    await finishEscalation(actor, str(f, "notice"));
    revalidatePath("/admin/reminders");
    revalidatePath("/reception", "layout");
    return { saved: true };
  } catch (e) {
    if (e instanceof BookingError) return { error: e.message };
    throw e;
  }
}
