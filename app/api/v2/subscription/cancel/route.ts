import { NextRequest, NextResponse } from "next/server";
import { authTransaction } from "@/lib/v2/runtime";
import { scheduleSubscriptionCancellation, SubscriptionError } from "@/lib/v2/subscription";

export const runtime = "nodejs";
export async function POST(request: NextRequest) {
  let validOrigin = false;
  try { const origin = new URL(request.headers.get("origin") || "");
    validOrigin = origin.host === request.headers.get("host") &&
      (origin.protocol === "https:" || (origin.protocol === "http:" && ["localhost","127.0.0.1"].includes(origin.hostname)));
  } catch { /* Invalid origin. */ }
  if (!validOrigin || !request.headers.get("content-type")?.startsWith("application/x-www-form-urlencoded"))
    return new Response(null,{status:403});
  const token = request.cookies.get("medbook_v2_session")?.value;
  if (!token) return new Response(null,{status:401});
  const form = await request.formData();
  const cancel = form.get("cancel") === "true";
  try {
    await authTransaction(c => scheduleSubscriptionCancellation(c,token,cancel));
    return NextResponse.redirect(new URL("/v2/pro/subscription?saved=1",request.headers.get("origin")!),{status:303});
  } catch (error) {
    if (error instanceof SubscriptionError) return NextResponse.redirect(
      new URL(`/v2/pro/subscription?error=${error.code}`,request.headers.get("origin")!),{status:303});
    return new Response("Subscription service is temporarily unavailable.",{status:503,headers:{"Cache-Control":"no-store"}});
  }
}
