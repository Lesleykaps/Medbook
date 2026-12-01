import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { ArrowRight } from "lucide-react";
import { ActionLink } from "@/components/ui/foundations";
import { db } from "@/lib/booking/database";
import { localPreview } from "@/lib/booking/session";
import { manualInvoicesEnabled, rehearsalBilling } from "@/lib/billing/access";
import { plansFor } from "@/lib/billing/subscriptions";
import type { Plan } from "@/lib/billing/types";
import { providerSignupMail } from "@/lib/onboarding/signup";
import { directoryMode } from "@/lib/discovery/context";
import { crawlableSite, publicOrigin } from "@/lib/discovery/metadata";

export async function proMetadata(
  title: string,
  description: string,
  path: string,
): Promise<Metadata> {
  const index = crawlableSite(await directoryMode());
  return {
    title,
    description,
    robots: { index, follow: index },
    ...(index && {
      alternates: { canonical: new URL(path, publicOrigin()!).href },
    }),
  };
}
export async function signupOptions() {
  const host = (await headers()).get("host");
  const mail = providerSignupMail(host);
  return {
    available: Boolean(mail),
    preview: mail?.mode === "preview",
    trial: manualInvoicesEnabled(),
  };
}
export function SetupLink({ available }: { available: boolean }) {
  return (
    <ActionLink href={available ? "/for-providers/signup" : "/access"}>
      {available ? "Set up your practice" : "Practice sign in"}{" "}
      <ArrowRight size={17} aria-hidden="true" />
    </ActionLink>
  );
}
export async function PublicPlans({ compact = false }: { compact?: boolean }) {
  const host = (await headers()).get("host");
  const proposed =
    localPreview(host) &&
    rehearsalBilling() &&
    process.env.MEDBOOK_PUBLIC_PRICING_APPROVED !== "1";
  const amounts =
    proposed || process.env.MEDBOOK_PUBLIC_PRICING_APPROVED === "1";
  let catalog: Plan[];
  try {
    catalog = await plansFor(db(), null);
  } catch {
    return (
      <p role="status">
        The plan comparison is temporarily unavailable. Please check back before
        choosing a plan.
      </p>
    );
  }
  if (!catalog.length) return <p>Plan details are being prepared.</p>;
  return (
    <div className="pro-plan-area">
      {proposed && (
        <p className="pro-plan-note">Proposed pilot prices · USD per month</p>
      )}
      {!amounts && (
        <p className="pro-plan-note">Paid plan prices are under review.</p>
      )}
      <ul className={"pro-plans" + (compact ? " pro-plans-compact" : "")}>
        {catalog.map((p) => {
          const amount =
            p.amount_cents === null
              ? "By agreement"
              : p.amount_cents === 0
                ? "Free"
                : amounts
                  ? p.currency +
                    " " +
                    (p.amount_cents / 100).toLocaleString("en-GB", {
                      maximumFractionDigits: 2,
                    })
                  : "Price pending";
          const seats =
            p.seat_limit === null
              ? "Seats by agreement"
              : p.seat_limit +
                " practitioner" +
                (p.seat_limit === 1 ? "" : "s");
          const branches =
            p.branch_limit === null
              ? "Branches by agreement"
              : p.branch_limit + " branch" + (p.branch_limit === 1 ? "" : "es");
          return (
            <li key={p.code}>
              <h3>{p.name}</h3>
              <p className="pro-price">{amount}</p>
              <p>
                {seats} · {branches.toLowerCase()}
              </p>
              {!compact && (
                <p>
                  {p.reception_enabled
                    ? "Reception access included"
                    : "Owner-managed diary"}
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
export function MoreLink({
  href,
  children,
}: {
  href: string;
  children: React.ReactNode;
}) {
  return (
    <Link className="pro-more" href={href}>
      {children} <ArrowRight size={16} aria-hidden="true" />
    </Link>
  );
}
