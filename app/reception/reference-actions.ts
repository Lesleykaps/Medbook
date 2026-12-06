"use server";

import { redirect } from "next/navigation";
import { findDeskBookingReference } from "@/lib/booking/reception";
import { requireReception } from "@/lib/booking/session";

type LookupState = { outcome?: "invalid" | "not-found" };

export async function openDeskAppointment(
  _state: LookupState,
  form: FormData,
): Promise<LookupState> {
  const actor = await requireReception();
  const result = await findDeskBookingReference(actor, form.get("reference"));
  if (result.status === "found")
    redirect("/reception/visits/" + encodeURIComponent(result.reference));
  return { outcome: result.status };
}
