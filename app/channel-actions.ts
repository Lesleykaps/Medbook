"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { currentActor } from "@/lib/booking/session";
import { channelConsent } from "@/lib/booking/channel-preferences";
import { BookingError } from "@/lib/booking/operations";
export async function updateChannel(form: FormData) {
  const actor = await currentActor();
  const staff = actor.role === "admin",
    path = staff ? "/admin/reminders/channels" : "/account/channels";
  const command = String(form.get("command"));
  if (
    (staff && (command !== "confirm" || form.get("verified") !== "on")) ||
    (!staff && command === "request" && form.get("consent") !== "on")
  )
    redirect(path + "?changed=1");
  try {
    await channelConsent(
      actor,
      staff ? String(form.get("account")) : actor.account,
      String(form.get("channel")),
      command,
      staff ? String(form.get("phone")) : null,
    );
  } catch (err) {
    if (err instanceof BookingError) redirect(path + "?changed=1");
    throw err;
  }
  revalidatePath(path);
  redirect(path + "?saved=1");
}
