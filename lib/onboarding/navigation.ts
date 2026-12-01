import { billingLinks } from "@/lib/billing/access";
import { roleHome, type Actor } from "@/lib/booking/types";

export async function providerWorkspace(actor: Actor) {
  const links = await billingLinks(actor);
  if (links.onboarding) return "/practice/onboarding";
  if (links.reviewer) return "/finance/subscriptions";
  return roleHome[actor.role];
}
