import { NextRequest, NextResponse } from "next/server";
import { ZodError } from "zod";
import { authTransaction } from "@/lib/v2/runtime";
import { AuthError } from "@/lib/v2/auth";
import { beginRevision, reviewApplication, setPublication, submitApplication, uploadEvidence, VerificationError, verifyAdminMfa } from "@/lib/v2/verification";

export const runtime = "nodejs";
const actions = new Set(["upload", "revise", "submit", "mfa", "review", "publish"]);
export async function POST(request: NextRequest, context: { params: Promise<{ action: string }> }) {
  const { action } = await context.params;
  if (!actions.has(action)) return new Response(null, { status: 404 });
  let sameOrigin = false;
  try {
    const origin = new URL(request.headers.get("origin") || "");
    sameOrigin = origin.host === request.headers.get("host") &&
      (origin.protocol === "https:" || (origin.protocol === "http:" && ["localhost", "127.0.0.1"].includes(origin.hostname)));
  } catch { /* Invalid origin. */ }
  if (!sameOrigin) return new Response(null, { status: 403 });
  const contentType = request.headers.get("content-type") || "";
  if (action === "upload" ? !contentType.startsWith("multipart/form-data") : !contentType.startsWith("application/x-www-form-urlencoded"))
    return new Response(null, { status: 403 });
  if (action === "upload" && Number(request.headers.get("content-length") || 0) > 5_500_000)
    return new Response(null, { status: 413 });
  const token = request.cookies.get("medbook_v2_session")?.value;
  if (!token) return new Response(null, { status: 401 });
  try {
    const form = await request.formData();
    const field = (key: string) => typeof form.get(key) === "string" ? String(form.get(key)) : "";
    let next = "/v2/onboarding?saved=1";
    if (action === "upload") {
      const file = form.get("evidence");
      if (!(file instanceof File)) throw new VerificationError("invalid");
      const result = await authTransaction(c => uploadEvidence(c, token, file));
      next = `/v2/onboarding?${result.quarantined ? "quarantined" : "scanned"}=1`;
    } else if (action === "revise") {
      await authTransaction(c => beginRevision(c, token));
      next = "/v2/onboarding?revised=1#verification";
    } else if (action === "submit") {
      await authTransaction(c => submitApplication(c, token));
      next = "/v2/onboarding?submitted=1";
    } else if (action === "mfa") {
      await authTransaction(c => verifyAdminMfa(c, token, field("code")));
        next = "/v2/admin";
    } else if (action === "publish") {
      await authTransaction(c => setPublication(c, token, field("enabled") === "true"));
      next = "/v2/onboarding?published=1";
    } else {
      await authTransaction(c => reviewApplication(c, token, {
        applicationId: field("applicationId"), decision: field("decision") as "approved" | "rejected" | "changes_requested", note: field("note"),
      }));
      next = "/v2/admin/verification?reviewed=1";
    }
    return NextResponse.redirect(new URL(next, request.headers.get("origin")!), { status: 303 });
  } catch (error) {
    if (error instanceof VerificationError || error instanceof ZodError || error instanceof AuthError) {
      const code = error instanceof VerificationError || error instanceof AuthError ? error.code : "invalid";
      const page = action === "mfa" ? "/v2/admin/challenge" : action === "review" ? "/v2/admin/verification" : "/v2/onboarding";
      return NextResponse.redirect(new URL(`${page}?error=${code}`, request.headers.get("origin")!), { status: 303 });
    }
    return new Response("Verification service is temporarily unavailable.", { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
