import { NextRequest, NextResponse } from "next/server";
import { ZodError } from "zod";
import { authTransaction } from "@/lib/v2/runtime";
import { adjustInvoice, configureBilling, reviewPayment, submitPayment, SubscriptionError } from "@/lib/v2/subscription";
import { VerificationError } from "@/lib/v2/verification";

export const runtime = "nodejs";
const actions = new Set(["submit","review","configure","adjust-invoice"]);
export async function POST(request: NextRequest, context: { params: Promise<{ action: string }> }) {
  const { action } = await context.params;
  if (!actions.has(action)) return new Response(null,{status:404});
  const origin = request.headers.get("origin");
  let valid = false;
  try { const url = new URL(origin || ""); valid = url.host === request.headers.get("host") &&
    (url.protocol === "https:" || (url.protocol === "http:" && ["localhost","127.0.0.1"].includes(url.hostname))); } catch { /* invalid */ }
  const contentType = request.headers.get("content-type") || "";
  if (!valid || !(contentType.startsWith("application/x-www-form-urlencoded") ||
    (action === "submit" && contentType.startsWith("multipart/form-data")))) return new Response(null,{status:403});
  if (action === "submit" && Number(request.headers.get("content-length") || 0)>2_500_000) return new Response(null,{status:413});
  const token = request.cookies.get("medbook_v2_session")?.value;
  if (!token) return new Response(null,{status:401});
  const form = await request.formData();
  const field = (name: string) => typeof form.get(name) === "string" ? String(form.get(name)) : "";
  const target = action === "submit" ? "/v2/pro/subscription" : "/v2/admin/billing";
  const go = (suffix: string) => NextResponse.redirect(new URL(`${target}?${suffix}`,origin!),{status:303});
  try {
    if (action === "submit") {
      const proof = form.get("proof");
      if (proof && !(proof instanceof File)) return go("error=invalid");
      await authTransaction(c => submitPayment(c,token,{
        invoiceId:field("invoiceId"),reference:field("reference"),note:field("note") },proof instanceof File && proof.size>0 ? proof : undefined));
    }
    else if (action === "review") await authTransaction(c => reviewPayment(c,token,{
      submissionId:field("submissionId"),decision:field("decision") as "approved" | "rejected",
      note:field("note"),verifiedExternally:field("verifiedExternally")==="on" }));
    else if (action === "adjust-invoice") await authTransaction(c => adjustInvoice(c,token,field("invoiceId"),field("adjustment") as "void" | "reopen",field("note")));
    else await authTransaction(c => configureBilling(c,token,field("instructions")));
    return go(action === "submit" ? "saved=1&kind=payment" : "saved=1");
  } catch (error) {
    if (error instanceof SubscriptionError || error instanceof VerificationError || error instanceof ZodError) {
      const code = error instanceof ZodError ? "invalid" : error.code;
      return go(`error=${code}`);
    }
    if (error && typeof error === "object" && "code" in error && error.code === "23505") return go("error=conflict");
    if (error instanceof Error && /payment proof (size|type)/i.test(error.message)) return go("error=invalid");
    return new Response("Billing service is temporarily unavailable.",{status:503,headers:{"Cache-Control":"no-store"}});
  }
}
