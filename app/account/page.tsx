import { channelsEnabled } from "@/lib/booking/channel-preferences";
import Link from "next/link";
import { ArrowRight, ShieldCheck, UserRound } from "lucide-react";
import { PatientFrame } from "@/components/booking/patient-frame";
import { AccountPreferences } from "@/components/booking/account-preferences";
import { Button, Notice } from "@/components/ui/foundations";
import { requirePatientPage } from "@/lib/booking/session";
import {
  preferencesFor,
  ownConsentHistory,
} from "@/lib/booking/patient-account";
import { signOutOtherSessions } from "@/app/patient-actions";
import { emailModeFor } from "@/lib/booking/store";
import { visitTime } from "@/lib/booking/types";
export const metadata = {
  title: "My account | MedBook",
  robots: { index: false, follow: false },
};
export default async function Account({
  searchParams,
}: {
  searchParams: Promise<{ sessions?: string }>;
}) {
  const actor = await requirePatientPage("/account");
  const [prefs, consent, q] = await Promise.all([
    preferencesFor(actor),
    ownConsentHistory(actor),
    searchParams,
  ]);
  return (
    <PatientFrame actor={actor} section="Account">
      <div className="portal-wrap">
        <header className="portal-heading">
          <p className="portal-context">Patient account</p>
          <h1>Account settings</h1>
        </header>
        <div className="portal-columns">
          <div className="portal-card-stack">
            <section className="portal-panel portal-account-id">
              <span className="portal-icon">
                <UserRound aria-hidden="true" />
              </span>
              <div>
                <h2>{actor.name}</h2>
                <p>{prefs.email ?? "Fictional preview account"}</p>
                {prefs.email && (
                  <span className="portal-muted">
                    {prefs.verified
                      ? "Verified account email"
                      : "Email verification pending"}
                  </span>
                )}
              </div>
              {prefs.email && !prefs.verified && (
                <Link href="/account/verify" className="portal-text">
                  Verify email
                </Link>
              )}
            </section>
            <AccountPreferences
              prefs={prefs}
              emailAvailable={Boolean(emailModeFor(actor))}
            />
            {consent.length > 0 && (
              <details className="portal-panel portal-disclosure">
                <summary>Email preference history</summary>
                <ul>
                  {consent.map((c, i) => (
                    <li key={i}>
                      {c.enabled ? "Email selected" : "Email deselected"} for
                      new bookings · {visitTime(c.at)}
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </div>
          <aside className="portal-side">
            {channelsEnabled(actor) && <section><h2>Communication permissions</h2><Link className="portal-text" href="/account/channels">Manage mobile updates and practice news</Link></section>}
            {!actor.demo && process.env.MEDBOOK_PLATFORM_ENABLED==="1" && <section><h2>Help and complaints</h2><p>Report a listing, booking issue or concern about your clinic.</p><Link className="portal-text" href="/account/support">View or submit a report</Link></section>}
            <section>
              <ShieldCheck aria-hidden="true" />
              <h2>Privacy</h2>
              <p>
                Request access, a correction, an export or deletion of your
                account data.
              </p>
              <Link className="portal-text" href="/account/privacy">
                Manage data requests <ArrowRight size={16} aria-hidden="true" />
              </Link>
            </section>
            <section>
              <h2>Signed-in devices</h2>
              <p>
                You can end the other sessions for this account and keep using
                this device.
              </p>
              <form action={signOutOtherSessions}>
                <Button type="submit" variant="secondary">
                  Sign out other devices
                </Button>
              </form>
              {q.sessions === "ended" && <Notice>Other sessions ended.</Notice>}
            </section>
          </aside>
        </div>
      </div>
    </PatientFrame>
  );
}
