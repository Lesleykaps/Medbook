import Link from "next/link";
import { notFound } from "next/navigation";
import { MapPin } from "lucide-react";
import { StatusChip } from "@/components/ui/foundations";
import { SetupForm } from "@/components/booking/provider-setup-form";
import { billMoney } from "@/lib/billing/types";
import { setupContext } from "../context";
import "../setup.css";

export const metadata = { title: "Directory profile preview | MedBook Pro" };
const weekdays = [
  "",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];
const clock = (n: number) =>
  String(Math.floor(n / 60)).padStart(2, "0") +
  ":" +
  String(n % 60).padStart(2, "0");
export default async function Preview() {
  const { setup: s } = await setupContext("/practice/onboarding/preview"),
    p = s.profile;
  if (!p) notFound();
  return (
    <div className="setup-surface">
      <Link href="/practice/onboarding">Back to practice setup</Link>
      <header className="setup-head">
        <div>
          <p className="setup-label">Directory profile preview</p>
          <h1>{p.doctor}</h1>
          <p>
            {p.discipline} · {p.qualifications}
          </p>
        </div>
        <StatusChip tone={s.published ? "success" : "neutral"}>
          {s.published ? "Published" : "Private preview"}
        </StatusChip>
      </header>
      <div className="setup-grid">
        <div>
          <section className="setup-section">
            <h2>Practice details</h2>
            <p>
              <MapPin size={16} aria-hidden="true" /> {s.name} · {s.city}
            </p>
            {p.biography && <p>{p.biography}</p>}
            {p.languages.length > 0 && (
              <p>Languages · {p.languages.join(", ")}</p>
            )}
          </section>
          <section className="setup-section">
            <h2>Services and fees</h2>
            <p>
              <strong>{p.visit}</strong> · {p.minutes} minutes ·{" "}
              {billMoney(p.fee_cents, p.currency)}
            </p>
            <Link
              href={
                "/practice/settings?branch=" + encodeURIComponent(s.clinic_id!)
              }
            >
              Manage service settings
            </Link>
          </section>
          <section className="setup-section">
            <h2>Weekly hours</h2>
            {s.hours.length ? (
              <>
                <p>Harare time (UTC+2)</p>
                <ul>
                  {s.hours.map((h) => (
                    <li key={h.weekday + "-" + h.start_minute}>
                      {weekdays[h.weekday]} · {clock(h.start_minute)}–
                      {clock(h.end_minute)}
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p>Weekly hours have yet to be added.</p>
            )}
            <Link
              href={
                "/admin/availability?doctor=" + encodeURIComponent(s.doctor_id!)
              }
            >
              Manage availability
            </Link>
          </section>
        </div>
        <aside className="setup-side">
          <h2>Profile details</h2>
          <p>
            This preview uses your saved practice details. Changes to approved
            details require a new directory review.
          </p>
          <details>
            <summary>Edit professional profile</summary>
            <SetupForm part="profile" profile={p} revision={s.revision} />
          </details>
        </aside>
      </div>
    </div>
  );
}
