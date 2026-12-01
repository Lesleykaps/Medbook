"use client";
import {
  useMemo,
  useRef,
  useState,
  useTransition,
  type FormEvent,
} from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Clock3 } from "lucide-react";
import { Button, Notice } from "@/components/ui/foundations";
import { moveVisit } from "@/app/booking-actions";
import { dayKey, timeLabel, visitTime, money } from "@/lib/booking/types";
type Option = { id: string; starts_at: string };
export function MovePatientVisit({
  reference,
  current,
  revision,
  options,
  fee,
}: {
  reference: string;
  current: string;
  revision: number;
  options: Option[];
  fee: number;
}) {
  const router = useRouter(),
    groups = useMemo(() => {
      const dates = new Map<string, Option[]>();
      for (const o of options) {
        const day = dayKey(o.starts_at);
        dates.set(day, [...(dates.get(day) ?? []), o]);
      }
      return dates;
    }, [options]);
  const [day, setDay] = useState<string>(groups.keys().next().value ?? ""),
    [slot, setSlot] = useState(""),
    [review, setReview] = useState<{
      item: Option;
      key: string;
      revision: number;
    } | null>(null);
  const [message, setMessage] = useState(""),
    [pending, start] = useTransition();
  const reviewTitle = useRef<HTMLHeadingElement>(null);
  const selected = options.find((o) => o.id === slot);
  function submit(e: FormEvent) {
    e.preventDefault();
    if (pending) return;
    if (!review) {
      if (selected) {
        setReview({ item: selected, revision, key: crypto.randomUUID() });
        setMessage("");
        requestAnimationFrame(() => reviewTitle.current?.focus());
      }
      return;
    }
    start(async () => {
      setMessage("");
      try {
        const r = await moveVisit(
          reference,
          review.item.id,
          review.revision,
          review.key,
        );
        if (r.signIn) {
          router.push(r.signIn);
          return;
        }
        if (r.error) {
          setMessage(r.error);
          setReview(null);
          setSlot("");
          router.refresh();
          return;
        }
        router.replace("/appointments/" + reference);
        router.refresh();
      } catch {
        setMessage(
          "The connection was interrupted. Retry this change or reopen the appointment to check its saved time.",
        );
      }
    });
  }
  return (
    <form className="portal-panel portal-move" onSubmit={submit}>
      <div className="portal-current">
        <Clock3 size={20} aria-hidden="true" />
        <div>
          <small>Currently booked</small>
          <strong>{visitTime(current)}</strong>
        </div>
      </div>
      {message && (
        <Notice tone="danger" announce="alert">
          {message}
        </Notice>
      )}
      {review ? (
        <>
          <h2 tabIndex={-1} ref={reviewTitle}>
            Review your new time
          </h2>
          <dl className="portal-facts">
            <div>
              <dt>New time</dt>
              <dd>{visitTime(review.item.starts_at)}</dd>
            </div>
            <div>
              <dt>Agreed fee</dt>
              <dd>{money(fee)}</dd>
            </div>
            <div>
              <dt>Booking reference</dt>
              <dd>{reference}</dd>
            </div>
          </dl>
          <p>Confirming releases your old time and updates the clinic diary.</p>
          <div className="portal-actions">
            <Button type="submit" pending={pending}>
              {pending ? "Saving…" : "Confirm new time"}
            </Button>
            <Button
              variant="secondary"
              disabled={pending}
              onClick={() => {
                setReview(null);
                setMessage("");
              }}
            >
              Edit selection
            </Button>
          </div>
        </>
      ) : options.length ? (
        <>
          <h2>Choose a new time</h2>
          <label className="portal-field">
            Available dates
            <select
              value={groups.has(day) ? day : ""}
              onChange={(e) => {
                setDay(e.target.value);
                setSlot("");
              }}
            >
              {!groups.has(day) && <option value="">Choose a date</option>}
              {[...groups.keys()].map((date) => (
                <option key={date}>{date}</option>
              ))}
            </select>
          </label>
          <fieldset className="portal-times">
            <legend>Available times · CAT</legend>
            {(groups.get(day) ?? []).map((o) => (
              <label key={o.id}>
                <input
                  type="radio"
                  name="newTime"
                  value={o.id}
                  checked={slot === o.id}
                  onChange={() => setSlot(o.id)}
                />
                <span>{timeLabel(o.starts_at)}</span>
              </label>
            ))}
          </fieldset>
          <Button type="submit" disabled={!selected}>
            Review new time <ArrowRight size={16} aria-hidden="true" />
          </Button>
        </>
      ) : (
        <>
          <h2>No replacement times available</h2>
          <p>
            Your original appointment is still booked. Check again or contact
            the clinic.
          </p>
          <Button variant="secondary" onClick={() => router.refresh()}>
            Refresh available times
          </Button>
        </>
      )}
    </form>
  );
}
