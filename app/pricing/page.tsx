import Link from "next/link";
import { medbookProPlan } from "@/lib/v2/marketplace";

export const dynamic = "force-dynamic";
export const metadata = {title:"MedBook Pro pricing",description:"One plan for independent practitioners on MedBook."};
export default async function Pricing() {
  const plan = await medbookProPlan();
  return <div className="v2-shell"><nav className="v2-nav" aria-label="MedBook"><Link href="/">MedBook</Link>
    <div className="v2-links"><Link href="/v2/marketplace">Find care</Link><Link href="/signin">Sign in</Link><Link href="/pro/signup">Create practitioner account</Link></div></nav>
    <main id="main-content" tabIndex={-1} className="v2-main"><section className="v2-card v2-card-wide"><span className="v2-eyebrow">MedBook Pro</span>
      <h1>One plan for independent practice</h1>
      {plan ? <><p>{plan.currency} {(plan.amount_minor/100).toFixed(2)} per month after a one-time {plan.trial_days}-day trial that starts at first eligible publication.</p>
        <p>Prepare your profile and credentials before verification. Your public listing requires approval, publication and an active entitlement.</p>
        <p>Subscription payments use administrator-verified instructions shown inside your practitioner workspace.</p></>
        : <p>Plan details are temporarily unavailable. Sign in to check your subscription.</p>}
      <p><Link href="/pro/signup">Create a practitioner account</Link></p>
    </section></main></div>;
}
