"use server";
import { cookies, headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { signalBookingWorker } from "@/lib/booking/queue";
import { redirect } from "next/navigation";
import {
  BookingError,
  cancel,
  changePreviewRole,
  reschedule,
  reviewPayment,
  setBlocked,
} from "@/lib/booking/store";
import {
  cookieName,
  currentActor,
  localPreview,
  patientDestination,
} from "@/lib/booking/session";
import {
  bookWithPayment,
  refreshWalletPayment,
  retryWalletPayment,
} from "@/lib/payments/service";
import {
  roleHome,
  type Checkout,
  type PaymentStatus,
  type Role,
  type TestScenario,
} from "@/lib/booking/types";

export async function switchView(form: FormData) {
  const actor = await currentActor();
  const target = String(form.get("view")) as Role;
  if (
    !actor.demo ||
    !Object.hasOwn(roleHome, target) ||
    !localPreview((await headers()).get("host"))
  )
    redirect("/access");
  const token = (await cookies()).get(cookieName)?.value;
  if (!token) redirect("/access");
  const reference = String(form.get("reference") ?? "") || undefined;
  await changePreviewRole(token, target, reference);
  revalidatePath("/", "layout");
  if (target === "patient")
    redirect(patientDestination(String(form.get("next") ?? "/")));
  redirect(
    roleHome[target] +
      (reference ? "?ref=" + encodeURIComponent(reference) : ""),
  );
}
export type MutationResult = {
  error?: string;
  reference?: string;
  payment?: PaymentStatus;
};

export async function moveVisit(
  reference: string,
  slot: string,
  revision: number,
): Promise<MutationResult> {
  const actor = await currentActor();
  try {
    await reschedule(actor, reference, slot, revision);
    await signalBookingWorker();
    revalidatePath("/", "layout");
    return { reference };
  } catch (error) {
    if (error instanceof BookingError) return { error: error.message };
    throw error;
  }
}

export async function acknowledgePayment(
  reference: string,
  attempt: string,
): Promise<MutationResult> {
  const actor = await currentActor();
  try {
    await reviewPayment(actor, reference, attempt);
    revalidatePath("/", "layout");
    return { reference };
  } catch (error) {
    if (error instanceof BookingError) return { error: error.message };
    throw error;
  }
}
export async function updateBooking(
  kind: "book" | "block" | "open" | "cancel",
  id: string,
  profileSlug?: string,
  checkout: Checkout = { method: "clinic" },
): Promise<MutationResult> {
  const actor = await currentActor();
  try {
    let reference: string | undefined;
    if (kind === "book")
      reference = await bookWithPayment(actor, id, profileSlug ?? "", checkout);
    else if (kind === "cancel") await cancel(actor, id);
    else if (kind === "block" || kind === "open")
      await setBlocked(actor, id, kind === "block");
    else return { error: "Unknown action." };
    if (kind === "book" || kind === "cancel") await signalBookingWorker();
    revalidatePath("/", "layout");
    return { reference };
  } catch (error) {
    if (error instanceof BookingError) return { error: error.message };
    throw error;
  }
}

export async function refreshPayment(
  reference: string,
  reconcileProvider = true,
): Promise<MutationResult> {
  const actor = await currentActor();
  try {
    const payment = await refreshWalletPayment(
      actor,
      reference,
      reconcileProvider,
    );
    if (payment !== "pending") {
      await signalBookingWorker();
      revalidatePath("/", "layout");
    }
    return { reference, payment };
  } catch (error) {
    if (error instanceof BookingError) return { error: error.message };
    throw error;
  }
}

export async function retryPayment(
  reference: string,
  scenario: TestScenario,
  expectedAttemptId: string,
): Promise<MutationResult> {
  const actor = await currentActor();
  try {
    await retryWalletPayment(actor, reference, scenario, expectedAttemptId);
    await signalBookingWorker();
    revalidatePath("/", "layout");
    return { reference };
  } catch (error) {
    if (error instanceof BookingError) return { error: error.message };
    throw error;
  }
}
