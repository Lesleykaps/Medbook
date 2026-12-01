import Image from "next/image";
import { CalendarDays, Clock3, UsersRound } from "lucide-react";
import {
  MoreLink,
  proMetadata,
  PublicPlans,
  SetupLink,
  signupOptions,
} from "@/components/booking/provider-acquisition";

export const generateMetadata = () =>
  proMetadata(
    "MedBook Pro for practices",
    "Manage your clinic diary, staff and directory listing in one practice workspace.",
    "/for-providers",
  );

export default async function ProviderLanding() {
  const { available } = await signupOptions();
  return (
    <>
      <section className="pro-hero">
        <div className="pro-wrap pro-hero-grid">
          <div>
            <p className="pro-kicker">For Zimbabwean practices</p>
            <h1>A shared diary for your practice.</h1>
            <p className="pro-lede">
              Give patients a time they can book and your front desk a calendar
              it can trust. Manage your practice from the first appointment to
              check-in.
            </p>
            <div className="pro-actions">
              <SetupLink available={available} />
              <MoreLink href="/pricing">Compare plans</MoreLink>
            </div>
          </div>
          <figure className="pro-product">
            <div className="pro-product-window">
              <Image
                src="/brand/pro-diary.webp"
                width={487}
                height={344}
                priority
                unoptimized
                alt="Week view in the practice calendar, with visit times, available hours and blocked periods."
              />
            </div>
            <figcaption>
              MedBook Pro calendar <span>Fictional practice</span>
            </figcaption>
          </figure>
        </div>
      </section>
      <div className="pro-wrap pro-sections">
        <section className="pro-workflow">
          <div>
            <p className="pro-kicker">Practice operations</p>
            <h2>From the diary to the front desk.</h2>
          </div>
          <ul>
            {[
              {
                icon: Clock3,
                title: "Set the hours patients can book",
                body: "Choose visit lengths and fees, set recurring hours and block leave or clinic closures.",
              },
              {
                icon: CalendarDays,
                title: "Book into one calendar",
                body: "Appointments made online or at reception share the same practitioner diary and booking reference.",
              },
              {
                icon: UsersRound,
                title: "Give each person a workspace",
                body: "Practitioners see their schedules. Reception staff can check in arrivals at their assigned branch.",
              },
            ].map(({ icon: Icon, title, body }) => (
              <li key={title}>
                <Icon aria-hidden="true" size={22} />
                <div>
                  <h3>{title}</h3>
                  <p>{body}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>
        <section aria-labelledby="pro-plan-title">
          <div className="pro-section-head">
            <div>
              <p className="pro-kicker">Practice plans</p>
              <h2 id="pro-plan-title">Choose the space you need.</h2>
            </div>
            <MoreLink href="/pricing">Full pricing details</MoreLink>
          </div>
          <PublicPlans compact />
        </section>
        <section className="pro-faq">
          <div>
            <h2>Before you join</h2>
          </div>
          <div>
            <details>
              <summary>When can patients find my practice?</summary>
              <p>
                Your workspace starts private. Submit your facility and
                practitioner credentials. The verification team reviews both
                before an approved profile can appear in the directory.
              </p>
            </details>
            <details>
              <summary>Can I set up on my own?</summary>
              <p>
                Yes. Choose individual practice and set up your own practitioner
                diary. You can return to the setup checklist each time you sign
                in.
              </p>
            </details>
            <details>
              <summary>Is the subscription part of a consultation fee?</summary>
              <p>
                You set the fee for each visit. A MedBook Pro subscription pays
                for the practice workspace. Patients see the consultation fee
                separately when booking.
              </p>
            </details>
          </div>
        </section>
      </div>
    </>
  );
}
