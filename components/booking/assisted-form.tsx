"use client";
import { useState, useTransition, useRef } from "react";
import { useRouter } from "next/navigation";
import { CalendarDays, MapPin, Search } from "lucide-react";
import { Button, Notice, TextField } from "@/components/ui/foundations";
import { confirmAssisted, lookUpPatient } from "@/app/reception/actions";
import {
  sourceLabels,
  localDay,
  type DeskService,
  type DeskTime,
  type DeskContact,
  type BookingSource,
} from "@/lib/booking/reception-types";
import { bookingPolicyKey, reviewWindow, clinicDate, money, timeLabel, visitTime } from "@/lib/booking/types";
export function TimeChoice({
  times,
  slot,
  choose,
}: {
  times: DeskTime[];
  slot: string;
  choose: (value: string) => void;
}) {
  const days = [...new Set(times.map((t) => localDay(new Date(t.at))))];
  const [date, setDate] = useState(days[0] ?? "");
  const day = days.includes(date) ? date : days[0];
  return (
    <>
      <label>
        Available date
        <select
          value={day ?? ""}
          onChange={(e) => {
            setDate(e.target.value);
            choose("");
          }}
        >
          {days.map((d) => (
            <option key={d} value={d}>
              {clinicDate(d + "T12:00:00Z", {
                weekday: "short",
                day: "numeric",
                month: "short",
                year: "numeric",
              })}
            </option>
          ))}
        </select>
      </label>
      <fieldset className="desk-times">
        <legend>Available times · CAT</legend>
        {times
          .filter((t) => localDay(new Date(t.at)) === day)
          .map((t) => (
            <label key={t.id}>
              <input
                type="radio"
                name="slot"
                value={t.id}
                checked={slot === t.id}
                onChange={() => choose(t.id)}
                required
              />
              <span>{timeLabel(t.at)}</span>
            </label>
          ))}
      </fieldset>
    </>
  );
}
export function AssistedForm({
  service,
  times,
  clinic,
  whatsapp,
  emailAvailable,
}: {
  service: DeskService;
  times: DeskTime[];
  clinic: string;
  whatsapp: boolean;
  emailAvailable: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [searching, search] = useTransition();
  const [query, setQuery] = useState(""),
    [matches, setMatches] = useState<DeskContact[] | null>(null),
    [person, setPerson] = useState<DeskContact | null>(null),
    [creating, setCreating] = useState(false);
  const [name, setName] = useState(""),
    [phone, setPhone] = useState(""),
    [distinct, setDistinct] = useState(false),
    [source, setSource] = useState<BookingSource>("phone"),
    [slot, setSlot] = useState(""),
    [email, setEmail] = useState(false);
  const [review, setReview] = useState(false),
    [error, setError] = useState(""),
    [key, setKey] = useState("");
  const version = useRef(0);
  const reviewTitle = useRef<HTMLHeadingElement>(null);
  const picked = times.find((t) => t.id === slot);
  const lookup = () => {
    const generation = ++version.current;
    setError("");
    setPerson(null);
    setCreating(false);
    setEmail(false);
    setMatches(null);
    search(async () => {
      try {
        const found = await lookUpPatient(query);
        if (generation === version.current) setMatches(found);
      } catch {
        if (generation === version.current)
          setError("Search could not finish. Try again.");
      }
    });
  };
  function clearPerson() {
    version.current++;
    setPerson(null);
    setCreating(false);
    setMatches(null);
    setEmail(false);
    setDistinct(false);
    setError("");
  }
  function submit() {
    if (!picked || (!person && !creating)) return;
    setError("");
    start(async () => {
      try {
        const result = await confirmAssisted({
          key,
          slot,
          service: service.slug,
          fee: service.fee,
          expectedBookingPolicy: bookingPolicyKey(service),
          expectedService: { name: service.visit, minutes: service.minutes },
          source,
          email,
          patient: person?.id ?? "",
          name: person ? "" : name,
          phone: person ? "" : phone,
          distinct,
        });
        if ("reference" in result) {
          router.push("/reception/visits/" + result.reference + "?created=1");
          router.refresh();
        } else {
          setError(result.error);
          setReview(false);
          router.refresh();
        }
      } catch {
        setError(
          "Could not confirm the result. Retry this booking to check its reference.",
        );
      }
    });
  }
  return (
    <div className="desk-booking">
      <aside className="desk-service">
        <CalendarDays size={24} aria-hidden="true" />
        <h2>{service.visit}</h2>
        <p>{service.doctor}</p>
        <p>
          <MapPin size={15} aria-hidden="true" />
          {clinic}
        </p>
        <dl>
          <div>
            <dt>Duration</dt>
            <dd>{service.minutes} minutes</dd>
          </div>
          <div>
            <dt>
              {service.booking_mode === "request"
                ? "Fee if approved"
                : "Due at clinic"}
            </dt>
            <dd>{money(service.fee)}</dd>
          </div>
        </dl>
      </aside>
      <div className="desk-card">
        {error && (
          <Notice tone="danger" announce="alert">
            {error}
          </Notice>
        )}
        {review ? (
          <>
            <h2 tabIndex={-1} ref={reviewTitle}>
              Review appointment
            </h2>
            <dl className="desk-facts">
              {[
                ["Patient", person?.name ?? name],
                ["Appointment time", picked && visitTime(picked.at)],
                ["Booking source", sourceLabels[source]],
                [
                  "Booking mode",
                  service.booking_mode === "request"
                    ? "Practitioner review · up to " +
                      reviewWindow(service.request_hours ?? 24)
                    : "Instant booking",
                ],
                [
                  "Payment",
                  money(service.fee) +
                    (service.booking_mode === "request"
                      ? " at clinic if approved"
                      : " due at clinic"),
                ],
                ["Email updates", email ? "Patient agreed" : "Off"],
              ].map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
            <div className="desk-actions">
              <Button pending={pending} onClick={submit}>
                {service.booking_mode === "request"
                  ? "Send appointment request"
                  : "Confirm booking"}
              </Button>
              <Button
                variant="secondary"
                disabled={pending}
                onClick={() => setReview(false)}
              >
                Edit details
              </Button>
            </div>
          </>
        ) : (
          <>
            <h2>Patient</h2>
            <form
              className="desk-lookup"
              onSubmit={(e) => {
                e.preventDefault();
                lookup();
              }}
            >
              <TextField
                label="Find a patient"
                hint="Search this clinic by name or full phone number."
                type="search"
                minLength={2}
                maxLength={100}
                required
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  clearPerson();
                }}
              />
              <Button type="submit" variant="secondary" pending={searching}>
                <Search size={16} aria-hidden="true" />
                Search
              </Button>
            </form>
            {matches !== null && !person && !creating && (
              <div className="desk-matches">
                <p role="status">
                  {matches.length
                    ? matches.length +
                      " matching " +
                      (matches.length === 1 ? "patient" : "patients")
                    : "No matching patients at this clinic."}
                </p>
                {matches.map((m) => (
                  <button
                    type="button"
                    key={m.id}
                    onClick={() => {
                      setPerson(m);
                      setError("");
                    }}
                  >
                    <strong>{m.name}</strong>
                    <small>
                      {m.phone_hint
                        ? "Phone ending " + m.phone_hint
                        : "Phone not recorded"}
                    </small>
                  </button>
                ))}
                <Button
                  variant="secondary"
                  onClick={() => {
                    setCreating(true);
                    setName(query);
                    setDistinct(false);
                  }}
                >
                  Create a new contact
                </Button>
              </div>
            )}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!picked || (!person && !creating)) {
                  setError("Select a patient and an available time.");
                  return;
                }
                setError("");
                setKey(key || crypto.randomUUID());
                setReview(true);
                requestAnimationFrame(() => reviewTitle.current?.focus());
              }}
            >
              {person && (
                <div className="desk-selected">
                  <strong>{person.name}</strong>
                  <button type="button" onClick={clearPerson}>
                    Change patient
                  </button>
                </div>
              )}
              {creating && (
                <div className="desk-contact">
                  <TextField
                    label="Patient name"
                    autoComplete="off"
                    required
                    maxLength={100}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                  <TextField
                    label="Patient phone"
                    type="tel"
                    autoComplete="off"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                  />
                  {matches?.some(
                    (m) =>
                      m.name.trim().toLowerCase() === name.trim().toLowerCase(),
                  ) && (
                    <label className="desk-check">
                      <input
                        type="checkbox"
                        checked={distinct}
                        onChange={(e) => setDistinct(e.target.checked)}
                      />
                      I confirmed this is a different person with the same name.
                    </label>
                  )}
                  <button
                    className="desk-inline"
                    type="button"
                    onClick={clearPerson}
                  >
                    Return to patient search
                  </button>
                </div>
              )}
              <h2>Visit details</h2>
              <TimeChoice times={times} slot={slot} choose={setSlot} />
              <label>
                Booking source
                <select
                  value={source}
                  onChange={(e) => setSource(e.target.value as BookingSource)}
                >
                  {(Object.keys(sourceLabels) as BookingSource[])
                    .filter((k) => k !== "whatsapp" || whatsapp)
                    .map((k) => (
                      <option key={k} value={k}>
                        {sourceLabels[k]}
                      </option>
                    ))}
                </select>
              </label>
              {person?.verified && emailAvailable && (
                <label className="desk-check">
                  <input
                    type="checkbox"
                    checked={email}
                    onChange={(e) => setEmail(e.target.checked)}
                  />
                  The patient agreed to appointment update emails for this visit
                  at their verified address.
                </label>
              )}
              <Button type="submit" disabled={(!person && !creating) || !slot}>
                Review appointment
              </Button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
