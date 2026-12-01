import { loopbackHost, sessionActor } from "@/lib/booking/session";
import { BillingAccessError } from "@/lib/billing/access";
import { BookingError } from "@/lib/booking/operations";
import { requestInvoice } from "@/lib/billing/ledger";

export async function POST(req: Request) {
  const headers = { "Cache-Control": "private, no-store" };
  const fail = (error: string, status: number) =>
    Response.json({ error }, { status, headers });
  const actor = await sessionActor();
  if (!actor) return fail("Sign in required.", 401);
  const origin = req.headers.get("origin"),
    host = req.headers.get("host");
  try {
    if (!origin || !host) return fail("Origin required.", 403);
    const source = new URL(origin);
    if (
      source.host !== host ||
      !(
        source.protocol === "https:" ||
        (source.protocol === "http:" && loopbackHost(host))
      )
    )
      return fail("Origin unavailable.", 403);
  } catch {
    return fail("Origin unavailable.", 403);
  }
  if (req.headers.get("content-type")?.split(";")[0] !== "application/json")
    return fail("Use a JSON request.", 415);
  let input;
  try {
    input = await req.json();
  } catch {
    return fail("Invalid JSON.", 400);
  }
  if (
    !input ||
    typeof input.plan_version !== "string" ||
    typeof input.request_key !== "string"
  )
    return fail("Supply a plan version and request key.", 400);
  try {
    const number = await requestInvoice(
      actor,
      input.plan_version,
      input.request_key,
      input.accept_limits === true,
    );
    return Response.json(
      { number, url: "/practice/billing/invoices/" + number },
      { headers },
    );
  } catch (e) {
    if (e instanceof BillingAccessError) return fail(e.message, 403);
    if (e instanceof BookingError) return fail(e.message, 409);
    throw e;
  }
}
