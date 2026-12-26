import { NextRequest, NextResponse } from "next/server";
import { ZodError } from "zod";
import { AuthError, beginPasswordReset, register, resendVerification, resetPassword, sessionUser, signIn, signOut, verifyEmail } from "@/lib/v2/auth";
import { authTransaction, deliverAccountLink } from "@/lib/v2/runtime";

export const runtime = "nodejs";
const cookieName = "medbook_v2_session";
const routes: Record<string, string> = {
  "register-patient": "/register", "register-practitioner": "/pro/signup", signin: "/signin",
  verify: "/verify-email", resend: "/verify-email", recover: "/forgot-password",
  reset: "/reset-password", signout: "/v2/account",
};
function browserOrigin(request: NextRequest) {
  const submitted = request.headers.get("origin");
  if (submitted && submitted !== "null") return submitted;
  const url = new URL(request.url);
  const host = request.headers.get("host");
  if (host) url.host = host;
  return url.origin;
}
function destination(request: NextRequest, path: string, key?: string, value?: string) {
  const url = new URL(path, browserOrigin(request));
  if (key && value) url.searchParams.set(key, value);
  return NextResponse.redirect(url, { status: 303 });
}
function field(form: FormData, key: string) {
  const value = form.get(key);
  return typeof value === "string" ? value : "";
}
function safeNext(value: string, request: NextRequest) {
  if (!value.startsWith("/v2/book/") || value.startsWith("//") || /[\r\n\\]/.test(value)) return "";
  try {
    const base = browserOrigin(request);
    const url = new URL(value,base);
    return url.origin === new URL(base).origin ? url.pathname + url.search : "";
  }
  catch { return ""; }
}

export async function POST(request: NextRequest, context: { params: Promise<{ action: string }> }) {
  const { action } = await context.params;
  if (!Object.hasOwn(routes, action)) return new Response(null, { status: 404 });
  const submittedOrigin = request.headers.get("origin");
  let sameOrigin = false;
  try {
    const parsed = new URL(submittedOrigin || "");
    sameOrigin = parsed.host === request.headers.get("host") &&
      (parsed.protocol === "https:" || (parsed.protocol === "http:" && ["localhost", "127.0.0.1"].includes(parsed.hostname)));
  } catch { /* Reject malformed Origin headers. */ }
  // Email clients can submit the one-time token form from an opaque browsing context.
  const opaqueTokenAction = ["verify", "reset"].includes(action) && submittedOrigin === "null";
  if ((!sameOrigin && !opaqueTokenAction) ||
      !request.headers.get("content-type")?.startsWith("application/x-www-form-urlencoded"))
    return new Response(null, { status: 403 });
  const redirectOrigin = browserOrigin(request);
  const form = await request.formData();
  const next = safeNext(field(form,"next"),request);
  try {
    if (action === "register-patient" || action === "register-practitioner") {
      const kind = action === "register-patient" ? "patient" : "practitioner";
      const result = await authTransaction(c => register(c, {
        kind, name: field(form, "name"), email: field(form, "email"), password: field(form, "password"),
        phone: field(form, "phone"), termsAccepted: field(form, "terms") === "on",
      }));
      await deliverAccountLink(result.email, "verify_email", result.verificationToken, submittedOrigin!,next);
      const url = new URL("/verify-email",submittedOrigin!); url.searchParams.set("sent","1"); if (next) url.searchParams.set("next",next);
      return NextResponse.redirect(url,{ status: 303 });
    }
    if (action === "verify") {
      await authTransaction(c => verifyEmail(c, field(form, "token")));
      const url = new URL("/signin",redirectOrigin); url.searchParams.set("verified","1"); if (next) url.searchParams.set("next",next);
      return NextResponse.redirect(url,{ status: 303 });
    }
    if (action === "resend") {
      const result = await authTransaction(c => resendVerification(c, field(form, "email")));
      if (result) await deliverAccountLink(result.email, "verify_email", result.token, submittedOrigin!,next);
      const url = new URL("/verify-email",submittedOrigin!); url.searchParams.set("sent","1"); if (next) url.searchParams.set("next",next);
      return NextResponse.redirect(url,{ status: 303 });
    }
    if (action === "recover") {
      const result = await authTransaction(c => beginPasswordReset(c, field(form, "email")));
      if (result) await deliverAccountLink(result.email, "reset_password", result.token, submittedOrigin!);
      return destination(request, "/forgot-password", "sent", "1");
    }
    if (action === "reset") {
      await authTransaction(c => resetPassword(c, field(form, "token"), field(form, "password")));
      return destination(request, "/signin", "reset", "1");
    }
    if (action === "signin") {
      const { result, user } = await authTransaction(async c => {
        const result = await signIn(c, field(form, "email"), field(form, "password"));
        return { result, user: await sessionUser(c, result.token) };
      });
      const response = destination(request, next || (user?.administrator ? "/v2/admin/challenge" : user?.practitioner ? "/v2/pro" : "/v2/patient"));
      response.cookies.set(cookieName, result.token, { httpOnly: true, sameSite: "lax", secure: new URL(submittedOrigin!).protocol === "https:", path: "/", maxAge: 7 * 86400 });
      return response;
    }
    const token = request.cookies.get(cookieName)?.value;
    if (token) await authTransaction(c => signOut(c, token));
    const response = destination(request, "/signin", "signedout", "1");
    response.cookies.delete(cookieName);
    return response;
  } catch (error) {
    if (error instanceof AuthError || error instanceof ZodError) {
      const code = error instanceof AuthError ? error.code : "invalid";
      const returnPath = routes[action];
      const response = destination(request, returnPath, "error", code);
      if (next) { const url = new URL(response.headers.get("location") || returnPath,redirectOrigin); url.searchParams.set("next",next); response.headers.set("location",url.href); }
      if (action === "reset") response.headers.set("Cache-Control", "no-store");
      return response;
    }
    return new Response("Account service is temporarily unavailable.", { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
