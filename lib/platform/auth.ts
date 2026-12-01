import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { NextResponse, type NextRequest } from "next/server";
import { transaction } from "../booking/service-database";
import { loopbackHost } from "../booking/session";
import {
  assertOperator,
  durableDenial,
  operatorForToken,
  platformEnabled,
  PlatformAccessError,
  type PlatformRole,
} from "./identity";

export const operatorCookie = "medbook_operator";
export const challengeCookie = "medbook_operator_challenge";

export function operatorDestination(raw?: string | null) {
  if (!raw || raw.length > 700) return "/platform";
  try {
    const url = new URL(raw, "http://medbook.local");
    if (
      url.origin !== "http://medbook.local" ||
      !/^\/platform(?:\/[a-zA-Z0-9_-]+){0,5}$/.test(url.pathname) ||
      /^\/platform\/access(?:\/|$)/.test(url.pathname)
    )
      return "/platform";
    const filters = new URLSearchParams();
    for (const f of [
      "status",
      "page",
      "role",
      "type",
      "kind",
      "workspace",
      "tab",
      "section",
      "filter",
      "q",
      "from",
      "to",
    ]) {
      const value = url.searchParams.get(f);
      if (value && value.length <= 80 && !/[\u0000-\u001f]/.test(value))
        filters.set(f, value);
    }
    return url.pathname + (filters.size ? "?" + filters.toString() : "");
  } catch {
    return "/platform";
  }
}
export function requirePlatformEnabled() {
  if (!platformEnabled()) notFound();
}
export const challengePath = (next: string, stepUp = false) =>
  "/platform/access/challenge?next=" +
  encodeURIComponent(operatorDestination(next)) +
  (stepUp ? "&step=again" : "");
export async function optionalOperator() {
  if (!platformEnabled()) return null;
  const token = (await cookies()).get(operatorCookie)?.value;
  return operatorForToken(token);
}
export async function requireOperator(
  next = "/platform",
  role?: PlatformRole,
  fresh = false,
) {
  requirePlatformEnabled();
  const actor = await optionalOperator();
  const destination = operatorDestination(next);
  if (!actor) {
    await durableDenial({
      operatorId: null,
      action: "session.required",
      target: role ?? "operator",
      reason: "sign_in",
    });
    redirect("/platform/access?next=" + encodeURIComponent(destination));
  }
  const requiredRole = role ?? actor.grants[0].role;
  try {
    await transaction((c) =>
      assertOperator(c, actor, requiredRole, undefined, fresh),
    );
  } catch (e) {
    if (!(e instanceof PlatformAccessError)) throw e;
    if (e.code === "mfa") redirect(challengePath(destination, true));
    if (e.code === "session")
      redirect("/platform/access?next=" + encodeURIComponent(destination));
    notFound();
  }
  return actor;
}

export function operatorSameOrigin(request: { headers: Pick<Headers, "get"> }) {
  const host = request.headers.get("host");
  try {
    const origin = new URL(request.headers.get("origin") ?? "");
    return (
      origin.host === host &&
      (origin.protocol === "https:" ||
        (origin.protocol === "http:" &&
          process.env.MEDBOOK_LOCAL_PREVIEW === "1" &&
          loopbackHost(host)))
    );
  } catch {
    return false;
  }
}
export function privateResponse(status: number) {
  return new NextResponse(null, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
}
export function operatorRedirect(path: string) {
  return new NextResponse(null, {
    status: 303,
    headers: { Location: path, "Cache-Control": "private, no-store" },
  });
}
export async function operatorForm(request: NextRequest) {
  if (!platformEnabled()) return privateResponse(404);
  if (!operatorSameOrigin(request)) return privateResponse(403);
  if (
    (request.headers.get("content-type") ?? "").split(";")[0].trim() !==
    "application/x-www-form-urlencoded"
  )
    return privateResponse(415);
  if (Number(request.headers.get("content-length")) > 8192)
    return privateResponse(413);
  const chunks: Uint8Array[] = [];
  let total = 0;
  const reader = request.body?.getReader();
  if (!reader) return privateResponse(400);
  try {
    for (;;) {
      const result = await reader.read();
      if (result.done) break;
      total += result.value.byteLength;
      if (total > 8192) {
        await reader.cancel();
        return privateResponse(413);
      }
      chunks.push(result.value);
    }
  } catch {
    return privateResponse(400);
  }
  return new URLSearchParams(Buffer.concat(chunks).toString("utf8"));
}
