"use server";

import { revalidatePath } from "next/cache";
import { CalendarChanged, saveAvailability } from "@/lib/booking/availability";
import type { AvailabilityDraft } from "@/lib/booking/calendar";
import { currentActor } from "@/lib/booking/session";
import { BookingError } from "@/lib/booking/store";

export async function updateAvailability(clinician: string, revision: number, draft: AvailabilityDraft) {
  const actor = await currentActor();
  try {
    const calendar = await saveAvailability(actor, clinician, revision, draft);
    revalidatePath("/", "layout");
    return { ok: true as const, calendar };
  } catch (error) {
    if (error instanceof BookingError) return { ok: false as const, message: error.message, stale: error instanceof CalendarChanged };
    throw error;
  }
}
