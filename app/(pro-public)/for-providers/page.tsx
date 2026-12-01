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
            <p className="pro-kicker">Practice management for Zimbabwe</p>
            <h1>Less administration.<br /><em>More time for patient care.</em></h1>
            <p className="pro-lede">
              Give patients a time they can book and your front desk a calendar
              it can trust. Manage your practice from the first appointment to
              check-in.
            </p>
            <div className="pro-actions">
              <SetupLink available={available} />
              <MoreLink href="#capabilities">Explore features</MoreLink>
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
              MedBook Pro calendar <span>Demo · Fictional practice</span>
            </figcaption>
          </figure>
        </div>
      </section>
      <div className="pro-wrap pro-sections">
        <section id="capabilities" className="pro-workflow">
          <div>
            <p className="pro-kicker">Practice operations</p>
            <h2>From the diary to the front desk.</h2>
            <Image className="practice-editorial" src="/clinic-consultation.webp" alt="" width={640} height={350} sizes="(max-width: 767px) 90vw, 36vw" />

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
        <section className="practice-onboarding">
          <h2>Bring your clinic online</h2>
          <ol>
            <li><h3>Open your workspace</h3><p>{available ? "Start practice setup with your work email." : "Use the invitation from your clinic to activate your account."}</p></li>
            <li><h3>Prepare the diary</h3><p>Set consultation fees, visit lengths and weekly hours for each practitioner.</p></li>
            <li><h3>Submit for review</h3><p>Public booking links become available after the practice and practitioner listings are approved.</p></li>
          </ol>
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
              <summary>Can an individual practitioner join?</summary>
              <p>
                An individual practice can have its own practitioner
                diary. You can return to the setup checklist each time you sign
                in.
              </p>
            </details>
            <details>
              <summary>How do I manage clinic closures?</summary><p>Use the availability calendar to add days off alongside recurring weekly hours.</p>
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
        <section className="practice-invitation"><h2>Ready to organise your practice?</h2><SetupLink available={available} /></section>
      </div>
    </>
  );
}
