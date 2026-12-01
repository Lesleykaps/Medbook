"use server";
import { revalidatePath } from "next/cache";
import { sessionActor } from "@/lib/booking/session";
import { BookingError } from "@/lib/booking/operations";
import {
  savePractice,
  savePractitioner,
  editProfile,
} from "@/lib/onboarding/practice";

export async function saveSetup(
  _: { error?: string; message?: string },
  form: FormData,
): Promise<{ error?: string; message?: string }> {
  const actor = await sessionActor();
  if (!actor)
    return { error: "Your session has ended. Sign in to resume setup." };
  const field = (key: string) => String(form.get(key) ?? "").trim();
  try {
    const part = field("part"),
      kind = field("kind");
    if (part === "practice" && (kind === "individual" || kind === "clinic"))
      await savePractice(actor, {
        kind,
        name: field("name"),
        city: field("city"),
      });
    else if (part === "service") {
      const fee = field("fee");
      if (!/^\d{1,6}(?:\.\d{1,2})?$/.test(fee))
        throw new BookingError(
          "Enter the consultation fee in USD with up to two decimal places.",
        );
      const [whole, cents = ""] = fee.split(".");
      await savePractitioner(actor, {
        practitioner: field("practitioner"),
        name: field("name"),
        discipline: field("discipline"),
        qualifications: field("qualifications"),
        service: field("service"),
        minutes: Number(field("minutes")),
        fee: Number(whole) * 100 + Number(cents.padEnd(2, "0")),
        biography: field("biography"),
        languages: field("languages"),
      });
    } else if (part === "profile")
      await editProfile(actor, {
        discipline: field("discipline"),
        qualifications: field("qualifications"),
        languages: field("languages"),
        biography: field("biography"),
        revision: Number(field("revision")),
      });
    else
      throw new BookingError("Choose an individual practice or clinic team.");
  } catch (e) {
    if (e instanceof BookingError) return { error: e.message };
    throw e;
  }
  for (const path of [
    "/practice/onboarding",
    "/practice/onboarding/preview",
    "/practice/calendar",
    "/practice/staff",
    "/practice/settings",
    "/practice/verification",
  ])
    revalidatePath(path);
  return { message: "Changes saved." };
}
