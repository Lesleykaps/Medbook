import { optionalOperator } from "@/lib/platform/auth";
import { PlatformAccessError } from "@/lib/platform/identity";
import { VerificationError } from "@/lib/platform/verification-types";
import {
  issueEvidenceTicket,
  readEvidenceTicket,
} from "@/lib/platform/evidence";
import { privateHeaders, localOrigin } from "@/lib/platform/http";
import { isUuid } from "@/lib/platform/operations";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };
function unavailable(status = 404) {
  return new Response(
    "This evidence is unavailable. Return to the case to request access again.",
    { status, headers: privateHeaders },
  );
}
function deliveryError(e: unknown) {
  if (e instanceof VerificationError || e instanceof PlatformAccessError)
    return unavailable(
      e instanceof PlatformAccessError && e.code === "mfa" ? 403 : 404,
    );
  throw e;
}
export async function POST(req: Request, ctx: Context) {
  if (!localOrigin(req)) return unavailable(403);
  const op = await optionalOperator(),
    { id } = await ctx.params;
  if (!op || !isUuid(id)) return unavailable();
  const form = await req.formData(),
    evidence = String(form.get("evidence") ?? "");
  if (!isUuid(evidence)) return unavailable();
  try {
    const token = await issueEvidenceTicket(op, id, evidence);
    return new Response(null, {
      status: 303,
      headers: {
        ...privateHeaders,
        Location:
          "/platform/verification/" +
          id +
          "/evidence?ticket=" +
          encodeURIComponent(token),
      },
    });
  } catch (e) {
    return deliveryError(e);
  }
}
export async function GET(req: Request, ctx: Context) {
  const op = await optionalOperator(),
    { id } = await ctx.params;
  if (!op || !isUuid(id)) return unavailable();
  try {
    const file = await readEvidenceTicket(
      op,
      new URL(req.url).searchParams.get("ticket") ?? "",
      id,
    );
    return new Response(new Uint8Array(file.bytes), {
      headers: {
        ...privateHeaders,
        "Content-Type": "text/plain; charset=utf-8",
        "Content-Disposition": 'inline; filename="credential-extract.txt"',
        "Content-Security-Policy":
          "sandbox; default-src 'none'; frame-ancestors 'none'",
      },
    });
  } catch (e) {
    return deliveryError(e);
  }
}
