import Link from "next/link";
import type { Actor } from "@/lib/booking/types";
import { dayKey, visitTime } from "@/lib/booking/types";
import { waitlistFor } from "@/lib/booking/waitlist";
import { registerInterest, removeInterest } from "@/app/waitlist-actions";
import { Button, Notice } from "@/components/ui/foundations";
export function WaitlistSignup({ slug }: { slug: string }) {
  return (
    <details className="portal-panel">
      <summary>Looking for an earlier time?</summary>
      <form action={registerInterest} className="portal-form">
        <input type="hidden" name="slug" value={slug} />
        <p>
          Join the waitlist to see available openings for this service in My
          appointments. You can leave at any time.
        </p>
        <label className="portal-field">
          Show openings within
          <select name="days" defaultValue="7">
            <option value="7">7 days</option>
            <option value="14">14 days</option>
            <option value="30">30 days</option>
          </select>
        </label>
        <Button type="submit" variant="secondary">
          Join waitlist
        </Button>
      </form>
    </details>
  );
}
export async function PatientWaitlists({
  actor,
  result,
}: {
  actor: Actor;
  result?: string;
}) {
  const entries = await waitlistFor(actor);
  if (!entries.length && !result) return null;
  return (
    <section id="waitlist" className="portal-panel">
      <h2>My waitlist</h2>
      {result === "joined" && (
        <Notice>Your waitlist preference is saved.</Notice>
      )}
      {result === "left" && <Notice>You left this waitlist.</Notice>}
      {result === "unavailable" && (
        <Notice tone="danger">
          This service is unavailable. Choose another service to join its
          waitlist.
        </Notice>
      )}
      {entries.map((entry) => (
        <article key={entry.doctor_id + "/" + entry.service_id}>
          <h3>
            {entry.doctor} · {entry.service}
          </h3>
          {entry.slot && entry.starts_at ? (
            <>
              <p>
                An opening is available on{" "}
                {visitTime(entry.starts_at.toISOString())}. The first patient to
                finish booking gets the time.
              </p>
              <Link
                className="portal-text"
                href={
                  "/doctors/" +
                  encodeURIComponent(entry.slug) +
                  "/book?opening=" +
                  encodeURIComponent(entry.slot)
                }
              >
                Review this opening
              </Link>
            </>
          ) : (
            <p>
              Watching for openings through{" "}
              {dayKey(entry.until_at.toISOString())}.
            </p>
          )}
          <form action={removeInterest}>
            <input type="hidden" name="doctor" value={entry.doctor_id} />
            <input type="hidden" name="service" value={entry.service_id} />
            <Button variant="secondary" type="submit">
              Leave waitlist
            </Button>
          </form>
        </article>
      ))}
    </section>
  );
}
