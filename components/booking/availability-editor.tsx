"use client";

import { CalendarDays, Clock3, Plus, X } from "lucide-react";
import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { updateAvailability } from "@/app/availability-actions";
import { availabilityProblem, sortPeriods, timeLabel, weekdays, type CalendarSnapshot, type WeeklyPeriod } from "@/lib/booking/calendar";
import { appointmentStatusLabels, clinicDate } from "@/lib/booking/types";

const halfHours = Array.from({ length: 49 }, (_, i) => i * 30);
const offDate = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short", year: "numeric" });
type PeriodRow = WeeklyPeriod & { key: string };

function savedRows(weekly: WeeklyPeriod[]): PeriodRow[] {
  return weekly.map((p) => ({ ...p, key: p.weekday + "-" + p.start }));
}

function samePeriods(a: WeeklyPeriod[], b: WeeklyPeriod[]) {
  return a.length === b.length && sortPeriods(a).every((p, i) => p.weekday === b[i].weekday && p.start === b[i].start && p.end === b[i].end);
}

function nextPeriod(weekday: number, rows: PeriodRow[]): WeeklyPeriod | undefined {
  if (!rows.length) return { weekday, start: 540, end: 1020 };
  const lastEnd = Math.max(...rows.map((p) => p.end));
  const available = halfHours.slice(0, -1).filter((m) => rows.every((p) => m < p.start || m >= p.end));
  const start = available.find((m) => m >= lastEnd) ?? available[0];
  if (start !== undefined) return { weekday, start, end: start + 30 };
}

export function AvailabilityEditor({ clinician, calendar, role }: {
  clinician: string; calendar: CalendarSnapshot; role: "doctor" | "admin";
}) {
  const [saved, setSaved] = useState(calendar);
  const [rows, setRows] = useState(() => savedRows(calendar.weekly));
  const [daysOff, setDaysOff] = useState(calendar.daysOff);
  const [date, setDate] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [stale, setStale] = useState(false);
  const [pending, startTransition] = useTransition();
  const nextKey = useRef(0);
  const dirty = !samePeriods(rows, saved.weekly) || daysOff.join() !== saved.daysOff.join();

  function clearFeedback() { setError(""); setMessage(""); }
  function editPeriod(key: string, field: "start" | "end", value: number) {
    clearFeedback();
    setRows((current) => current.map((p) => p.key === key ? { ...p, [field]: value } : p));
  }
  function addDay() {
    clearFeedback();
    if (!date) { setError("Choose a date to add."); return; }
    const next = [...daysOff, date].sort();
    const problem = availabilityProblem({ daysOff: next, weekly: [] }, saved.today);
    if (problem) { setError(problem); return; }
    setDaysOff(next);
    setDate("");
  }
  function resetDraft(snapshot: CalendarSnapshot) {
    setRows(savedRows(snapshot.weekly));
    setDaysOff(snapshot.daysOff);
    setDate("");
  }
  function save() {
    clearFeedback();
    // Include a date still in the picker when the user goes straight to Save.
    const draft = {
      weekly: rows.map(({ weekday, start, end }) => ({ weekday, start, end })),
      daysOff: date ? [...daysOff, date].sort() : daysOff,
    };
    const problem = availabilityProblem(draft, saved.today);
    if (problem) { setError(problem); return; }
    startTransition(async () => {
      try {
        const result = await updateAvailability(clinician, saved.revision, draft);
        if (!result.ok) { setError(result.message); setStale(result.stale); return; }
        setSaved(result.calendar);
        resetDraft(result.calendar);
        setMessage("Availability saved. The booking calendar is up to date.");
      } catch {
        setError("Couldn’t confirm the save. Reload the calendar to check the latest hours.");
        setStale(true);
      }
    });
  }
  const agenda = role === "admin" ? "/admin/appointments" : "/doctor/schedule";
  return (
    <div className="availability">
      <fieldset className="availability-grid" disabled={pending || stale}>
        <legend className="sr-only">Edit availability</legend>
        <section className="staff-panel">
          <header className="availability-panel-head">
            <Clock3 size={20} aria-hidden="true" />
            <div><h2>Weekly hours</h2><p>Patients can book within these hours. Use separate periods for a break.</p></div>
          </header>
          {weekdays.map((label, i) => {
            const weekday = i + 1;
            const periods = rows.filter((p) => p.weekday === weekday);
            const next = nextPeriod(weekday, periods);
            return (
              <div className="availability-day" key={label} role="group" aria-label={label}>
                <h3>{label}</h3>
                <div className="availability-periods">
                  {periods.length === 0 && <span className="availability-closed">Closed</span>}
                  {periods.map((p, j) => (
                    <div className="availability-period" key={p.key}>
                      <select aria-label={label + " start " + (j + 1)} value={p.start} onChange={(e) => editPeriod(p.key, "start", Number(e.target.value))}>
                        {halfHours.slice(0, -1).map((m) => <option key={m} value={m}>{timeLabel(m)}</option>)}
                      </select>
                      <span className="availability-to">to</span>
                      <select aria-label={label + " end " + (j + 1)} value={p.end} onChange={(e) => editPeriod(p.key, "end", Number(e.target.value))}>
                        {halfHours.slice(1).map((m) => <option key={m} value={m}>{timeLabel(m)}</option>)}
                      </select>
                      <button type="button" className="availability-remove" aria-label={"Remove " + label + " period " + (j + 1)} onClick={() => {
                        clearFeedback(); setRows((current) => current.filter((row) => row.key !== p.key));
                      }}><X size={17} aria-hidden="true" /></button>
                    </div>
                  ))}
                </div>
                {next && <button type="button" aria-label={"Add hours for " + label} className="availability-add" onClick={() => {
                  clearFeedback();
                  const row = { ...next, key: "new-" + nextKey.current++ };
                  setRows((current) => [...current, row]);
                }}><Plus size={15} aria-hidden="true" /> Add hours</button>}
              </div>
            );
          })}
        </section>
        <section className="staff-panel availability-days-off">
          <header className="availability-panel-head">
            <CalendarDays size={20} aria-hidden="true" />
            <div><h2>Days off</h2><p>Close individual dates while keeping your weekly hours.</p></div>
          </header>
          <div className="availability-exceptions">
            <label htmlFor="availability-date">Date</label>
            <div className="availability-date-input">
              <input id="availability-date" type="date" value={date} min={saved.today} onChange={(e) => { clearFeedback(); setDate(e.target.value); }} onKeyDown={(e) => {
                if (e.key === "Enter") { e.preventDefault(); addDay(); }
              }} />
              <button type="button" className="staff-secondary" onClick={addDay}>Add day</button>
            </div>
            {daysOff.length === 0 ? <p className="availability-empty">No upcoming days off.</p> : (
              <ul>{daysOff.map((d) => <li key={d}><time dateTime={d}>{offDate.format(new Date(d + "T00:00:00Z"))}</time>
                <button type="button" className="availability-remove" aria-label={"Remove day off " + d} onClick={() => {
                  clearFeedback(); setDaysOff((current) => current.filter((day) => day !== d));
                }}><X size={17} aria-hidden="true" /></button></li>)}</ul>
            )}
          </div>
        </section>
      </fieldset>
      <div className="availability-save">
        <button type="button" className="staff-primary" disabled={pending || stale || (!dirty && !date)} onClick={save}>{pending ? "Saving…" : "Save availability"}</button>
        {(dirty || date) && !stale && <button type="button" disabled={pending} className="availability-add" onClick={() => { resetDraft(saved); clearFeedback(); }}>Discard changes</button>}
        <span role="status">{message || ((dirty || date) && !error ? "Unsaved changes" : "")}</span>
        {error && <p role="alert">{error}</p>}
        {stale && <a href={role === "admin" ? "/admin/availability?doctor=" + encodeURIComponent(clinician) : "/doctor/availability?doctor=" + encodeURIComponent(clinician)}>Reload saved availability</a>}
      </div>
      {saved.conflicts.length > 0 && (
        <section className="availability-conflicts" aria-label="Appointments outside hours">
          <h2>Appointments outside hours</h2>
          <p>These visits still have their original times. Open an appointment to review it.</p>
          <ul>{saved.conflicts.map((v) => <li key={v.reference}>
            <Link href={agenda + "?ref=" + encodeURIComponent(v.reference)}>{v.reference}</Link>
            <span>{clinicDate(v.starts_at, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} · {appointmentStatusLabels[v.status]}</span>
          </li>)}</ul>
        </section>
      )}
    </div>
  );
}
