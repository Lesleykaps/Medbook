import {
  MoreLink,
  proMetadata,
  PublicPlans,
  SetupLink,
  signupOptions,
} from "@/components/booking/provider-acquisition";

export const generateMetadata = () =>
  proMetadata(
    "Practice pricing | MedBook Pro",
    "Compare plans, practitioner seats, branches and billing terms for your MedBook practice.",
    "/pricing",
  );
export default async function Pricing() {
  const { available, trial } = await signupOptions();
  return (
    <div className="pro-wrap pro-pricing">
      <MoreLink href="/for-providers">MedBook Pro overview</MoreLink>
      <header>
        <p className="pro-kicker">MedBook Pro pricing</p>
        <h1>Plans for your practice.</h1>
        <p className="pro-lede">
          Choose by the number of practitioners and branches you run, and
          whether someone at reception needs access.
        </p>
      </header>
      <section aria-labelledby="compare">
        <h2 id="compare">Compare monthly plans</h2>
        <PublicPlans />
      </section>
      <section className="pro-terms">
        <div>
          <h2>How billing works</h2>
          <SetupLink available={available} />
        </div>
        <dl>
          <div>
            <dt>Starting your practice</dt>
            <dd>
              Basic starts free.{" "}
              {trial
                ? "You can opt into a 14-day Clinic trial at signup. When it ends, new premium usage pauses unless a paid term is arranged."
                : "Clinic trials are currently paused."}{" "}
              Keeping access to existing appointments is independent of the
              plan.
            </dd>
          </div>
          <div>
            <dt>Paying for a term</dt>
            <dd>
              Paid terms use monthly invoices and verified payments. An owner
              requests the invoice. Renewal requires a new paid term. Annual
              billing is unavailable.
            </dd>
          </div>
          <div>
            <dt>Fees and allowances</dt>
            <dd>
              Self-service setup is free. The pilot has no paid messaging
              add-ons or published message allowance. Tax treatment and any
              separately agreed services must be confirmed before a paid
              invoice. Enterprise capacity and pricing require a separate
              agreement.
            </dd>
          </div>
          <div>
            <dt>Fees for patients</dt>
            <dd>
              Patients can discover and book care for free. Each practice sets
              the consultation fee shown on its profile.
            </dd>
          </div>
        </dl>
      </section>
    </div>
  );
}
