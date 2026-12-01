"use server";
import {moveTimes} from "@/lib/booking/move-times";
import { cookies, headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { signalBookingWorker } from "@/lib/booking/queue";
import { redirect } from "next/navigation";
import {
  BookingError,
  SlotUnavailable,
  cancel,
  decideRequest,
  changePreviewRole,
  reschedule,
  reviewPayment,
  setBlocked,
} from "@/lib/booking/store";
import {
  cookieName,
  currentActor,
  sessionActor,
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
    !actor.demo || target === 'receptionist' ||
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
  slotUnavailable?: boolean;
  signIn?: string;
  reference?: string;
  payment?: PaymentStatus;
};

export async function moveVisit(
  reference: string,
  slot: string,
  revision: number,
  operationKey?: string,
): Promise<MutationResult> {
  const actor = await sessionActor();
  if (!actor)
    return {
      signIn:
        "/access?next=" +
        encodeURIComponent(
          patientDestination("/appointments/" + reference + "/reschedule"),
        ),
    };
  try {
    await reschedule(actor, reference, slot, revision, operationKey);
    await signalBookingWorker();
    revalidatePath("/", "layout");
    return { reference };
  } catch (error) {
    if (error instanceof BookingError)
      return {
        error: error.message,
        slotUnavailable: error instanceof SlotUnavailable,
      };
    throw error;
  }
}

export async function reviewBookingRequest(
  reference: string,
  revision: number,
  decision: "approve" | "decline",
  reason: string | null,
  key: string,
): Promise<MutationResult> {
  const actor = await sessionActor();
  if (!actor) return { signIn: "/access" };
  try {
    await decideRequest(actor, reference, revision, decision, reason, key);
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
  expectedRevision?: number,
): Promise<MutationResult> {
  const actor = await sessionActor();
  if (!actor)
    return {
      signIn:
        "/access?next=" +
        encodeURIComponent(
          patientDestination(
            kind === "book"
              ? "/doctors/" + profileSlug + "/book"
              : "/appointments",
          ),
        ),
    };
  try {
    let reference: string | undefined;
    if (kind === "book")
      reference = await bookWithPayment(actor, id, profileSlug ?? "", {
        ...checkout,
        expectedBookingPolicy: checkout.expectedBookingPolicy ?? "instant",
      });
    else if (kind === "cancel")
      await cancel(actor, id, expectedRevision, checkout.operationKey);
    else if (kind === "block" || kind === "open")
      await setBlocked(actor, id, kind === "block");
    else return { error: "Unknown action." };
    if (kind === "book" || kind === "cancel") await signalBookingWorker();
    revalidatePath("/", "layout");
    return { reference };
  } catch (error) {
    if (error instanceof SlotUnavailable) {
      revalidatePath("/doctors", "layout");
      return { error: error.message, slotUnavailable: true };
    }
    if (error instanceof BookingError) return { error: error.message };
    throw error;
  }
}

export async function confirmAppointment(
  slot: string,
  profileSlug: string,
  checkout: Checkout,
): Promise<MutationResult> {
  const result = await updateBooking("book", slot, profileSlug, checkout);
  if (result.reference)
    redirect("/appointments?ref=" + encodeURIComponent(result.reference));
  return result;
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
export async function doctorMoveChoices(reference:string){
 const actor=await sessionActor();if(!actor || actor.role!=="doctor" || !/^MB-[A-Z0-9]{1,32}$/.test(reference))return [];
 return (await moveTimes(actor,reference)).map(t=>t.id);
}
