import { NextRequest } from "next/server";
import { authTransaction } from "@/lib/v2/runtime";
import { readPaymentProof } from "@/lib/v2/payment-proof";
import { VerificationError } from "@/lib/v2/verification";

export const runtime = "nodejs";
export async function GET(request: NextRequest, context:{params:Promise<{id:string}>}) {
  const token = request.cookies.get("medbook_v2_session")?.value;
  if (!token) return new Response(null,{status:401});
  const { id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response(null,{status:404});
  try {
    const proof = await authTransaction(c => readPaymentProof(c,token,id));
    if (!proof) return new Response(null,{status:404});
    const filename = proof.filename.replace(/[^a-zA-Z0-9._ -]/g,"_").slice(0,120);
    return new Response(new Uint8Array(proof.bytes),{headers:{
      "Content-Type":"application/octet-stream","Content-Disposition":`attachment; filename="${filename}"`,
      "Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff",
      "Content-Security-Policy":"sandbox","Referrer-Policy":"no-referrer" }});
  } catch (error) {
    if (error instanceof VerificationError) return new Response(null,{status:403});
    return new Response("Private proof is unavailable.",{status:503,headers:{"Cache-Control":"no-store"}});
  }
}
