import { NextRequest, NextResponse } from "next/server";
import { ZodError } from "zod";
import { authTransaction } from "@/lib/v2/runtime";
import { manageAccount, PlatformError, resolveSupportCase, submitSupportCase, updateCatalog } from "@/lib/v2/platform-admin";
import { VerificationError } from "@/lib/v2/verification";

export const runtime = "nodejs";
const actions = new Set(["account","catalog","ticket","support"]);
export async function POST(request: NextRequest, context: {params:Promise<{action:string}>}) {
  const { action } = await context.params;
  if (!actions.has(action)) return new Response(null,{status:404});
  const origin = request.headers.get("origin");
  let sameOrigin = false;
  try { const url = new URL(origin || ""); sameOrigin = url.host===request.headers.get("host") &&
    (url.protocol==="https:" || (url.protocol==="http:" && ["localhost","127.0.0.1"].includes(url.hostname))); } catch { /* invalid */ }
  if (!sameOrigin || !request.headers.get("content-type")?.startsWith("application/x-www-form-urlencoded")) return new Response(null,{status:403});
  const token = request.cookies.get("medbook_v2_session")?.value;
  if (!token) return new Response(null,{status:401});
  const form = await request.formData();
  const field = (key:string) => typeof form.get(key)==="string" ? String(form.get(key)) : "";
  const target = action==="ticket" ? "/v2/support" : action==="support" ? "/v2/admin/support"
    : action==="catalog" ? "/v2/admin/marketplace" : field("kind")==="patient" ? "/v2/admin/patients" : "/v2/admin/practitioners";
  const go = (suffix:string) => NextResponse.redirect(new URL(`${target}?${suffix}`,origin!),{status:303});
  try {
    if (action==="account") await authTransaction(c => manageAccount(c,token,{
      kind:field("kind") as "patient" | "practitioner" | "moderate",id:field("id"),
      suspended:field("suspended")==="true",note:field("note"),publicName:field("publicName") }));
    else if (action==="catalog") await authTransaction(c => updateCatalog(c,token,{
      action:field("catalogAction"),id:field("id"),professionId:field("professionId"),
      name:field("name"),slug:field("slug"),active:field("active")==="true",count:field("count"),note:field("note") }));
    else if (action==="ticket") await authTransaction(c => submitSupportCase(c,token,{
      category:field("category"),subject:field("subject"),detail:field("detail") }));
    else await authTransaction(c => resolveSupportCase(c,token,field("id"),field("status") as "in_progress" | "resolved",field("note")));
    return go("saved=1");
  } catch(error) {
    if (error instanceof PlatformError || error instanceof VerificationError || error instanceof ZodError) return go(`error=${error instanceof ZodError ? "invalid" : error.code}`);
    if (error && typeof error==="object" && "code" in error && error.code==="23505") return go("error=conflict");
    return new Response("Platform service is temporarily unavailable.",{status:503,headers:{"Cache-Control":"no-store"}});
  }
}
