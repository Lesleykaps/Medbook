import { notFound } from "next/navigation";
import { requirePractice } from "@/lib/booking/session";
import { billingLinks } from "@/lib/billing/access";
import { onboardingFor } from "@/lib/onboarding/practice";
import { platformEnabled } from "@/lib/platform/operations";

export async function setupContext(path: string) {
  const actor = await requirePractice(path, true);
  if (!(await billingLinks(actor)).onboarding) notFound();
  return {
    actor,
    setup: await onboardingFor(actor),
    verification: platformEnabled(),
  };
}
