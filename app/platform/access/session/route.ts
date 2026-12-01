import { NextRequest, NextResponse } from "next/server";
import { AccessBusy } from "@/lib/booking/identity";
import { loopbackHost } from "@/lib/booking/session";
import {
  clearOperatorChallenge,
  completeOperatorLogin,
  endOperatorSession,
  operatorForToken,
  refreshOperatorSession,
  revokeOwnOtherSessions,
  startOperatorLogin,
  PlatformAccessError,
} from "@/lib/platform/identity";
import {
  challengeCookie,
  challengePath,
  operatorCookie,
  operatorDestination,
  operatorForm,
  operatorRedirect,
  privateResponse,
} from "@/lib/platform/auth";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const data = await operatorForm(request);
  if (data instanceof NextResponse) return data;
  const field = (key: string) => data.get(key) ?? "";
  const mode = field("mode"),
    next = operatorDestination(field("next"));
  const token = request.cookies.get(operatorCookie)?.value;
  const ticket = request.cookies.get(challengeCookie)?.value;
  const options = {
    httpOnly: true,
    sameSite: "strict" as const,
    path: "/platform",
    secure:
      !loopbackHost(request.headers.get("host")) ||
      request.headers.get("origin")!.startsWith("https:"),
  };
  if (mode === "logout") {
    await endOperatorSession(token);
    await clearOperatorChallenge(ticket);
    const response = operatorRedirect("/platform/access?signedout=1");
    response.cookies.set(operatorCookie, "", { ...options, maxAge: 0 });
    response.cookies.set(challengeCookie, "", { ...options, maxAge: 0 });
    response.headers.set("Clear-Site-Data", '"cache"');
    return response;
  }
  if (mode === "login") {
    const entry = "/platform/access?next=" + encodeURIComponent(next);
    try {
      const id = await startOperatorLogin(field("email"), field("password"));
      if (!id) return operatorRedirect(entry + "&error=credentials");
      // A password alone issues only a pre-authentication ticket.
      await clearOperatorChallenge(ticket);
      await endOperatorSession(token);
      const response = operatorRedirect(challengePath(next));
      response.cookies.set(operatorCookie, "", { ...options, maxAge: 0 });
      response.cookies.set(challengeCookie, id, { ...options, maxAge: 300 });
      return response;
    } catch (e) {
      if (e instanceof AccessBusy)
        return operatorRedirect(entry + "&error=busy");
      throw e;
    }
  }
  if (mode === "mfa" || mode === "stepup") {
    const again = mode === "stepup";
    let newToken: string | null;
    if (again) {
      const actor = await operatorForToken(token);
      if (!actor)
        return operatorRedirect(
          "/platform/access?next=" + encodeURIComponent(next),
        );
      newToken = await refreshOperatorSession(actor, field("code"));
    } else {
      if (!ticket)
        return operatorRedirect(
          "/platform/access?error=expired&next=" + encodeURIComponent(next),
        );
      newToken = await completeOperatorLogin(ticket, field("code"));
    }
    if (!newToken)
      return operatorRedirect(challengePath(next, again) + "&error=code");
    const response = operatorRedirect(next);
    response.cookies.set(challengeCookie, "", { ...options, maxAge: 0 });
    response.cookies.set(operatorCookie, newToken, {
      ...options,
      maxAge: 8 * 3600,
    });
    return response;
  }
  if (mode === "revoke-others") {
    const actor = await operatorForToken(token);
    if (!actor)
      return operatorRedirect("/platform/access?next=%2Fplatform%2Faccount");
    if (field("confirm") !== "yes")
      return operatorRedirect("/platform/account?error=confirm");
    try {
      await revokeOwnOtherSessions(actor);
    } catch (e) {
      if (e instanceof PlatformAccessError && e.code === "mfa")
        return operatorRedirect(challengePath("/platform/account", true));
      if (e instanceof PlatformAccessError) return privateResponse(403);
      throw e;
    }
    return operatorRedirect("/platform/account?done=1");
  }
  return privateResponse(400);
}
