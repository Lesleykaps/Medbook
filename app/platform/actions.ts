"use server";
import { revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";
import { cookieName, sessionActor } from "@/lib/booking/session";
import { BookingError } from "@/lib/booking/operations";
import { operatorSameOrigin, requireOperator } from "@/lib/platform/auth";
import { decidePilot, submitPilot } from "@/lib/platform/pilot-approval";
import { PlatformAccessError } from "@/lib/platform/identity";
import {
  caseRef,
  isUuid,
  openSupportCase,
  progressCase,
} from "@/lib/platform/operations";
import { securityChange } from "@/lib/platform/registers";
import { draftFaq, publishFaq } from "@/lib/platform/content";
import { changeAccountStanding, reconcile } from "@/lib/platform/finance";
import {
  saveVerification,
  reviewVerification,
} from "@/lib/platform/verification";
import {
  VerificationError,
  decisionReasons,
  type CaseInput,
  type ReviewDecision,
} from "@/lib/platform/verification-types";

export type Feedback = {
  message?: string;
  error?: string;
  event?: string;
  href?: string;
};
const text = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
function confirm(f: FormData) {
  if (!f.has("confirm"))
    throw new BookingError(
      "Confirm the effect of this change before continuing.",
    );
}
function touch(paths: string[]) {
  for (const p of paths) revalidatePath(p);
}
function errorResult(e: unknown): Feedback {
  if (
    e instanceof BookingError ||
    e instanceof VerificationError ||
    e instanceof PlatformAccessError
  )
    return { error: e.message };
  throw e;
}
export async function submitCredential(
  _old: Feedback,
  f: FormData,
): Promise<Feedback> {
  if (!operatorSameOrigin({ headers: await headers() }))
    return { error: "Reopen the form on MedBook to continue." };
  const actor = await sessionActor();
  if (!actor) return { error: "Sign in to your practice again." };
  try {
    const selection = text(f, "subject");
    let subject: unknown;
    try {
      subject = JSON.parse(selection);
    } catch {
      throw new BookingError("Choose a credential subject.");
    }
    if (
      !Array.isArray(subject) ||
      subject.length !== 3 ||
      !["provider", "facility"].includes(subject[0]) ||
      typeof subject[1] !== "string" ||
      !(subject[2] === null || typeof subject[2] === "string")
    )
      throw new BookingError("Choose a credential subject.");
    const input: CaseInput = {
      kind: subject[0],
      clinicId: subject[1],
      doctorId: subject[2],
      caseId: text(f, "caseId") || undefined,
      version: f.has("version") ? Number(text(f, "version")) : undefined,
      regulator: text(f, "regulator"),
      registration: text(f, "registration"),
      scope: text(f, "scope"),
      submit: text(f, "intent") === "submit",
    };
    const file = f.get("evidence");
    if (file && typeof file !== "string" && file.size) {
      if (file.size > 32 * 1024)
        throw new BookingError("Choose a text extract of 32 KB or less.");
      input.file = {
        name: file.name,
        type: file.type,
        bytes: new Uint8Array(await file.arrayBuffer()),
      };
    }
    const saved = await saveVerification(actor, input);
    touch(["/practice/verification", "/platform/verification", "/platform"]);
    return {
      message: input.submit
        ? "Credential submitted for independent review."
        : "Draft saved.",
      href: "/practice/verification?case=" + saved.id,
    };
  } catch (e) {
    return errorResult(e);
  }
}
export async function reportIssue(
  _old: Feedback,
  f: FormData,
): Promise<Feedback> {
  if (!operatorSameOrigin({ headers: await headers() }))
    return { error: "Reopen the form on MedBook to continue." };
  const actor = await sessionActor();
  if (!actor) return { error: "Sign in to report an issue." };
  try {
    const id = await openSupportCase(actor, text(f, "topic"), text(f, "key"));
    touch([
      "/practice/support",
      "/account/support",
      "/platform/support",
      "/platform",
    ]);
    return { message: "Report " + caseRef(id) + " was received." };
  } catch (e) {
    return errorResult(e);
  }
}
export async function governanceAction(
  _old: Feedback,
  f: FormData,
): Promise<Feedback> {
  if (!operatorSameOrigin({ headers: await headers() }))
    return { error: "Reopen the form on MedBook to continue." };
  const kind = text(f, "kind"),
    ws = text(f, "workspace"),
    id = text(f, "id"),
    reason = text(f, "reason"),
    action = text(f, "action");
  try {
    if (
      kind === "verification" &&
      isUuid(id) &&
      Object.hasOwn(decisionReasons, action)
    ) {
      const path = "/platform/verification/" + id,
        op = await requireOperator(path, "verification", true);
      const result = await reviewVerification(op, id, {
        decision: action as ReviewDecision,
        version: Number(text(f, "version")),
        reason,
        registryRef: text(f, "registryRef"),
        checkedOn: text(f, "checkedOn"),
        expiresOn: text(f, "expiresOn"),
        confirm: f.has("confirm"),
      });
      touch([
        path,
        "/platform/verification",
        "/platform",
        "/practice/verification",
        "/platform/providers",
        "/platform/practices",
        "/doctors",
        "/clinics",
      ]);
      return {
        message:
          action === "claim"
            ? "Case assigned to you."
            : "Credential decision recorded.",
        event: result.auditId,
      };
    }
    if (!isUuid(ws)) throw new BookingError("Choose an assigned practice.");
    let event: string, path: string, message: string;
    if (kind === "support") {
      path = "/platform/support";
      const op = await requireOperator(path, "support", true);
      if (action === "resolve" || action === "escalate") confirm(f);
      event = await progressCase(
        op,
        ws,
        id,
        Number(text(f, "revision")),
        action,
        reason,
      );
      message = "Support case updated.";
      touch(["/account/support", "/practice/support"]);
    } else if (kind === "finance") {
      path = "/platform/subscriptions";
      const op = await requireOperator(path, "finance", true);
      confirm(f);
      if (action === "verify") {
        const result = await reconcile(op, ws, text(f, "invoice"), id, {
          reference: text(f, "reference"),
          method: text(f, "method"),
          amount: text(f, "amount"),
          currency: text(f, "currency"),
        });
        event = result.auditId;
        message =
          result.status === "verified"
            ? "Transfer verified. The practice can open its receipt."
            : "A discrepancy was recorded for finance review.";
      } else if (action === "suspend" || action === "restore") {
        event = await changeAccountStanding(
          op,
          ws,
          action === "suspend",
          Number(text(f, "revision")),
          reason,
        );
        message = "Subscription status updated.";
      } else throw new BookingError("Choose a finance action.");
      touch(["/practice/billing"]);
    } else if (kind === "security") {
      path = "/platform/settings";
      const op = await requireOperator(path, "security", true);
      confirm(f);
      event = await securityChange(op, ws, id, action, text(f, "role"), reason);
      message = "Access change recorded.";
    } else if (kind === "content") {
      path = "/platform/content";
      const op = await requireOperator(path, "operations", true);
      if (action === "submit")
        event = await draftFaq(
          op,
          ws,
          text(f, "clinic"),
          text(f, "topic"),
          text(f, "answer"),
        );
      else if (action === "publish" || action === "decline") {
        confirm(f);
        event = await publishFaq(op, ws, id, action === "publish");
      } else throw new BookingError("Choose a content action.");
      message =
        action === "submit"
          ? "Revision submitted for independent review."
          : action === "publish"
            ? "Answer approved for the public clinic page."
            : "Revision declined.";
      touch(["/clinics"]);
    } else throw new BookingError("Choose an available action.");
    touch([path, "/platform", "/platform/audit"]);
    return { message, event };
  } catch (e) {
    return errorResult(e);
  }
}

export async function submitPilotApproval(_old: Feedback, f: FormData): Promise<Feedback> {
  if (!operatorSameOrigin({ headers: await headers() }))
    return { error: "Reopen the form on MedBook to continue." };
  try {
    if (text(f, "scope").length > 650) throw new BookingError("Choose a current offering.");
    let scope;
    try { scope = JSON.parse(text(f, "scope")); }
    catch { throw new BookingError("Choose a current offering."); }
    const event = await submitPilot((await cookies()).get(cookieName)?.value, {
      scope, agreement: text(f,"agreement"), notice: text(f,"notice"),
      backupRegion: text(f,"backupRegion"), backupDays: Number(text(f,"backupDays")),
      confirmed: f.get("confirm") === "on",
    });
    touch(["/practice/pilot","/platform/pilot"]);
    return { message: "Submitted. Public booking was not enabled.", event };
  } catch (e) { return errorResult(e); }
}

export async function reviewPilotApproval(_old: Feedback, f: FormData): Promise<Feedback> {
  if (!operatorSameOrigin({ headers: await headers() }))
    return { error: "Reopen the form on MedBook to continue." };
  const op = await requireOperator("/platform/pilot", "verification", true);
  try {
    confirm(f);
    const decision = text(f,"decision");
    if (decision !== "approved" && decision !== "declined" && decision !== "revoked")
      throw new BookingError("Choose a valid decision.");
    await decidePilot(op,text(f,"id"),decision);
    touch(["/practice/pilot","/platform/pilot"]);
    return { message: decision === "approved" ? "Sign-off recorded. The separate public booking switch is unchanged." : "Sign-off closed. New public bookings are not authorized by this record." };
  } catch (e) { return errorResult(e); }
}
