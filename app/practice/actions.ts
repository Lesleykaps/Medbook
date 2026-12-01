"use server";
import { db } from "@/lib/booking/clinic-database";
import { audit, practiceReasonLabels } from "@/lib/practice/access";
import { revalidatePath } from "next/cache";
import { sessionActor } from "@/lib/booking/session";
import { BookingError } from "@/lib/booking/operations";
import {
  changeStaff,
  inviteStaff,
  transferOwner,
  type InvitationInput,
} from "@/lib/practice/staff";
import {
  addOffering,
  saveBranch,
  saveException,
  saveOffering,
} from "@/lib/practice/settings";
export type PracticeFeedback = {
  error?: string;
  message?: string;
  code?: string;
  recipient?: string;
};
export async function practiceChange(
  _previous: PracticeFeedback,
  f: FormData,
): Promise<PracticeFeedback> {
  const actor = await sessionActor();
  if (!actor || actor.demo || actor.role === "patient")
    return { error: "Sign in to an authorized practice account." };
  const str = (key: string) => String(f.get(key) ?? "").trim(),
    num = (key: string) => (str(key) === "" ? NaN : Number(str(key)));
  const reason = str("reason"),
    id = str("id"),
    branch = str("branch"),
    op = str("op");
  try {
    let code: string | undefined;
    let recipient: string | undefined;
    switch (op) {
      case "invite": {
        const res = await inviteStaff(
          actor,
          {
            name: str("name"),
            email: str("email"),
            role: str("role") as InvitationInput["role"],
            branch,
            discipline: str("discipline"),
          },
          reason,
        );
        code = res.code;
        recipient = str("email");
        break;
      }
      case "revoke":
      case "reissue":
      case "assign": {
        if (op === "revoke" && !f.has("confirm"))
          throw new BookingError(
            "Confirm that this member should lose access.",
          );
        ({ code, recipient } = await changeStaff(
          actor,
          id,
          op,
          branch,
          reason,
          op === "assign" ? str("previousBranch") : undefined,
        ));
        break;
      }
      case "propose":
      case "accept":
      case "withdraw": {
        if (!f.has("confirm"))
          throw new BookingError("Confirm the ownership change.");
        await transferOwner(actor, op, str("nominee"), reason, str("offerId"));
        break;
      }
      case "branch":
        await saveBranch(
          actor,
          {
            id: id || undefined,
            revision: num("revision"),
            name: str("name"),
            city: str("city"),
            move: str("move") === "" ? null : num("move"),
            cancel: num("cancel"),
            requestHours: f.has("requestHours") ? num("requestHours") : undefined,
          },
          reason,
        );
        break;
      case "addService":
      case "service": {
        const value = str("fee");
        if (!/^\d{1,6}(\.\d{1,2})?$/.test(value))
          throw new BookingError(
            "Enter the USD fee with up to two decimal places.",
          );
        const service = {
          service: str("service"),
          fee: Math.round(Number(value) * 100),
          minutes: num("minutes"),
          buffer: num("buffer"),
          lead: num("lead"),
          horizon: num("horizon"),
          bookingMode: f.has("bookingMode") ? str("bookingMode") : undefined,
        };
        if (op === "service")
          await saveOffering(actor, id, num("revision"), service, reason);
        else await addOffering(actor, branch, str("person"), service, reason);
        break;
      }
      case "exception":
      case "removeException": {
        const clock = (key: string) => {
          const t = str(key);
          return /^([01]\d|2[0-3]):[0-5]\d$/.test(t)
            ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3))
            : NaN;
        };
        await saveException(
          actor,
          id,
          num("revision"),
          str("day"),
          clock("start"),
          clock("end"),
          op === "removeException",
        );
        break;
      }
      default:
        throw new BookingError("Choose an available practice action.");
    }
    revalidatePath("/", "layout");
    const messages: Record<string, string> = {
      invite: "Invitation ready.",
      reissue: "Replacement invitation ready.",
      revoke: "Access revoked.",
      assign: "Branch assignment saved.",
      propose: "Ownership offer recorded.",
      accept: "Ownership transferred.",
      withdraw: "Ownership offer withdrawn.",
      branch: "Branch settings saved.",
      service: "Service saved.",
      addService: "Service added. Set its weekly hours to open bookings.",
      exception: "Special hours published.",
      removeException: "Weekly hours restored for this date.",
    };
    return { message: messages[op], code, recipient };
  } catch (e) {
    if (e instanceof BookingError) {
      if (
        actor.role === "admin" &&
        [
          "invite",
          "revoke",
          "assign",
          "reissue",
          "propose",
          "accept",
          "withdraw",
        ].includes(op)
      ) {
        await audit(
          db(),
          actor,
          "staff_change_declined",
          null,
          null,
          Object.hasOwn(practiceReasonLabels, reason) ? reason : "permissions",
          "declined",
        );
      }
      return { error: e.message };
    }
    throw e;
  }
}
