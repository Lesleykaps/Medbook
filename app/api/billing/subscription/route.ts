import { sessionActor } from "@/lib/booking/session";
import {
  BillingAccessError,
  manualInvoicesEnabled,
} from "@/lib/billing/access";
import { accountBilling } from "@/lib/billing/read";
export async function GET() {
  const headers = { "Cache-Control": "private, no-store" };
  const actor = await sessionActor();
  if (!actor)
    return Response.json(
      { error: "Sign in required." },
      { status: 401, headers },
    );
  try {
    const { subscription, usage } = await accountBilling(actor);
    return Response.json(
      { subscription, usage, manual_invoices: manualInvoicesEnabled() },
      { headers },
    );
  } catch (e) {
    if (e instanceof BillingAccessError)
      return Response.json(
        { error: "Owner access required." },
        { status: 403, headers },
      );
    throw e;
  }
}
