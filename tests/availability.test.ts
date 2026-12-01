import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { availabilityFor, CalendarChanged, saveAvailability } from "../lib/booking/availability";
import type { AvailabilityDraft } from "../lib/booking/calendar";
import { checkoutCalendar } from "../lib/booking/checkout-calendar";
import { closePool, db, transaction } from "../lib/booking/database";
import { provisionClinic } from "../lib/booking/provision";
import { actorFor, book, cancel, changePreviewRole, directoryFor, newPreview, reschedule, setBlocked, slotsFor, visitsFor } from "../lib/booking/store";
import { timeLabel, type Actor, type Slot } from "../lib/booking/types";
import roster from "../scripts/pilot-clinic.example.json";

after(closePool);

test("checkout groups times at Harare midnight and preserves each slot's identity and availability", () => {
  const slots: Slot[] = [
    { id: "19", visit_type_id: "visit", starts_at: "2026-11-30T21:30:00.000Z", state: "booked" },
    { id: "20", visit_type_id: "visit", starts_at: "2026-11-30T22:00:00.000Z", state: "blocked" },
    { id: "21", visit_type_id: "visit", starts_at: "2026-11-30T22:30:00.000Z", state: "open" },
  ];
  const days = checkoutCalendar(slots);
  assert.deepEqual(days.map((day) => day.label), ["30 Nov 2026", "01 Dec 2026"]);
  assert.deepEqual(days.map((day) => day.slots.map((slot) => slot.id)), [["19"], ["20", "21"]]);
  assert.deepEqual(days.flatMap((day) => day.slots), slots.map((slot) => ({
    id: slot.id, startsAt: Date.parse(slot.starts_at), state: slot.state,
  })));
  assert.deepEqual(checkoutCalendar([]), []);
});

async function roles() {
  const token = await newPreview();
  const patient = (await actorFor(token))!;
  await changePreviewRole(token, "doctor");
  const doctor = (await actorFor(token))!;
  await changePreviewRole(token, "admin");
  const admin = (await actorFor(token))!;
  return { patient, doctor, admin };
}
function localDate(instant: string) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Africa/Harare" }).format(new Date(instant));
}
function plusDays(date: string, days: number) {
  const d = new Date(date + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

test("a doctor publishes split shifts, an admin closes a date, and both patient entry points follow the same calendar", async () => {
  const { patient, doctor, admin } = await roles();
  const id = doctor.account;
  const { calendar } = await availabilityFor(doctor);
  assert.ok(calendar?.weekly.length);
  const mine = (await directoryFor(patient)).find((d) => d.doctor_id === id)!;
  const start = new Date(calendar.today + "T00:00:00Z").getUTCDay();
  const nextSaturday = plusDays(calendar.today, (6 - start + 7) % 7 || 7);
  const periods = [{ weekday: 6, start: 510, end: 570 }, { weekday: 6, start: 1410, end: 1440 }];
  const published = await saveAvailability(doctor, id, calendar.revision, { weekly: periods, daysOff: [] });
  const patients = () => slotsFor(patient, id);
  const daySlots = (await patients()).filter((s) => localDate(s.starts_at) === nextSaturday);
  assert.deepEqual(daySlots.map((s) => timeLabel(s.starts_at)), ["08:30", "09:00", "23:30"]);
  const first = (await patients()).find((s) => s.state === "open")!;
  assert.equal((await directoryFor(patient, mine.slug))[0].next_open, first.starts_at);
  const appointment = await book(patient, daySlots[0].id, mine.slug);
  const visit = (await visitsFor(doctor)).find((v) => v.reference === appointment)!;
  const closed = await saveAvailability(admin, id, published.revision, { weekly: periods, daysOff: [nextSaturday] });
  assert.ok(closed.conflicts.some((c) => c.reference === appointment));
  assert.ok(!(await patients()).some((s) => localDate(s.starts_at) === nextSaturday));
  assert.ok((await patients()).some((s) => localDate(s.starts_at) === plusDays(nextSaturday, 7)));
  assert.equal((await directoryFor(patient, mine.slug))[0].next_open, (await patients()).find((s) => s.state === "open")!.starts_at);
  await assert.rejects(book(patient, daySlots[1].id, mine.slug), /unavailable/);
  await assert.rejects(reschedule(doctor, appointment, daySlots[1].id, visit.revision), /unavailable/);
  await assert.rejects(setBlocked(doctor, daySlots[1].id, false), /unavailable/);
  for (const actor of [doctor, admin, patient])
    assert.deepEqual((await visitsFor(actor)).find((v) => v.reference === appointment), visit);
  await saveAvailability(admin, id, closed.revision, { weekly: periods, daysOff: [] });
  assert.deepEqual((await patients()).filter((s) => localDate(s.starts_at) === nextSaturday).map((s) => s.id), daySlots.map((s) => s.id));
});

test("closures protect confirmed appointments and wallet holds, even after cancellation or expiry", async () => {
  const { doctor, patient, admin } = await roles();
  const id = doctor.account;
  const { calendar } = await availabilityFor(doctor);
  assert.ok(calendar);
  const times = (await slotsFor(patient, id)).filter((s) => s.state === "open");
  const slug = (await directoryFor(patient)).find((d) => d.doctor_id === id)!.slug;
  const confirmed = await book(patient, times[0].id, slug);
  const hold = await book(patient, times[1].id, slug, { id: randomUUID(), method: "ecocash", mode: "simulator", scenario: "delayed" });
  await setBlocked(doctor, times[2].id, true);
  const before = (await visitsFor(patient)).filter((v) => [confirmed, hold].includes(v.reference));
  const closed = await saveAvailability(doctor, id, calendar.revision, { weekly: [], daysOff: [] });
  assert.equal((await slotsFor(patient, id)).length, 0);
  assert.equal((await directoryFor(patient, slug))[0].next_open, null);
  assert.ok(closed.conflicts.some((v) => v.reference === confirmed && v.status === "confirmed"));
  assert.ok(closed.conflicts.some((v) => v.reference === hold && v.status === "awaiting_payment"));
  assert.deepEqual((await visitsFor(admin)).filter((v) => [confirmed, hold].includes(v.reference)), before);
  const retained = (await slotsFor(doctor, id)).filter((s) => [times[0].id, times[1].id].includes(s.id));
  assert.ok(retained.length === 2 && retained.every((s) => s.state === "booked"));
  await cancel(patient, confirmed);
  await db().query("UPDATE appointments SET hold_until=now()-interval '1 second' WHERE workspace_id=$1 AND reference=$2", [doctor.workspace, hold]);
  await db().query("SELECT medbook_expire_holds($1)", [doctor.workspace]);
  assert.ok(!(await availabilityFor(doctor)).calendar!.conflicts.some((c) => [confirmed, hold].includes(c.reference)));
  await db().query("SELECT seed_demo_directory($1)", [doctor.workspace]);
  assert.equal((await slotsFor(patient, id)).length, 0);
  await saveAvailability(admin, id, closed.revision, calendar);
  const restored = await slotsFor(patient, id);
  assert.equal(restored.find((s) => s.id === times[0].id)?.state, "open");
  assert.equal(restored.find((s) => s.id === times[1].id)?.state, "open");
  assert.equal(restored.find((s) => s.id === times[2].id)?.state, "blocked");
});

test("only authorized staff can change a calendar and simultaneous saves cannot overwrite each other", async () => {
  const { doctor, patient, admin } = await roles();
  const { clinicians } = await availabilityFor(admin);
  const other = clinicians.find((c) => c.id !== doctor.account)!;
  assert.ok(other);
  const { calendar } = await availabilityFor(doctor);
  assert.ok(calendar);
  assert.deepEqual((await availabilityFor(doctor)).clinicians.map((c) => c.id), [doctor.account]);
  const draft = { weekly: [], daysOff: [] };
  await assert.rejects(availabilityFor(patient));
  await assert.rejects(saveAvailability(patient, doctor.account, 1, draft));
  await assert.rejects(availabilityFor(doctor, other.id));
  await assert.rejects(saveAvailability(doctor, other.id, 1, draft));
  await assert.rejects(saveAvailability(admin, "missing-doctor", 1, draft), /unavailable/);
  const foreign = await roles();
  const foreignCalendar = (await availabilityFor(foreign.doctor)).calendar!;
  await assert.rejects(saveAvailability(admin, doctor.account, calendar.revision, { weekly: [{ weekday: 2, start: 540, end: 610 }], daysOff: [] }), /half-hour/);
  for (const invalid of [
    { weekly: [{ weekday: 2, start: 540, end: 660 }, { weekday: 2, start: 600, end: 720 }], daysOff: [] },
    { weekly: [{ weekday: 7, start: 600, end: 600 }], daysOff: [] },
    { weekly: [], daysOff: ["2099-02-30"] }, { weekly: [], daysOff: [plusDays(calendar.today, -1)] },
  ]) await assert.rejects(saveAvailability(doctor, doctor.account, calendar.revision, invalid));
  assert.deepEqual((await availabilityFor(doctor)).calendar, calendar);
  const writes = await Promise.allSettled([
    saveAvailability(admin, doctor.account, calendar.revision, draft),
    saveAvailability(doctor, doctor.account, calendar.revision, { ...draft, daysOff: [plusDays(calendar.today, 42)] }),
  ]);
  assert.equal(writes.filter((r) => r.status === "fulfilled").length, 1);
  assert.ok(writes.some((r) => r.status === "rejected" && r.reason instanceof CalendarChanged));
  assert.equal((await availabilityFor(doctor)).calendar!.revision, calendar.revision + 1);
  assert.deepEqual((await availabilityFor(foreign.doctor)).calendar, foreignCalendar);
  const otherCalendar = (await availabilityFor(admin, other.id)).calendar!;
  assert.ok(otherCalendar.weekly.length);
  await saveAvailability(admin, other.id, otherCalendar.revision, draft);
  assert.deepEqual((await availabilityFor(admin, other.id)).calendar!.weekly, []);
});

test("clinic roster reruns retain managed hours, and rolling publication honors days off without replacing slot identities", async () => {
  const workspace = randomUUID();
  const config = { ...roster, workspace, members: roster.members.map((m) => ({ ...m, email: m.id + "." + workspace + "@example.test" })) };
  await transaction((client) => provisionClinic(client, config));
  const doctor: Actor = { workspace, account: "clinician", name: "Clinician", role: "doctor", demo: false };
  const id = doctor.account;
  const { calendar } = await availabilityFor(doctor);
  assert.ok(calendar);
  assert.equal(calendar.weekly.length, 10);
  const horizon = plusDays(calendar.today, 28);
  const weekday = new Date(horizon + "T00:00:00Z").getUTCDay() || 7;
  const draft: AvailabilityDraft = { weekly: [{ weekday, start: 1410, end: 1440 }], daysOff: [plusDays(horizon, 7)] };
  const saved = await saveAvailability(doctor, id, calendar.revision, draft);
  await transaction((client) => provisionClinic(client, config));
  assert.deepEqual((await availabilityFor(doctor)).calendar, saved);
  const existing = await slotsFor(doctor, id);
  const tail = existing.find((s) => localDate(s.starts_at) === horizon)!;
  assert.ok(tail);
  const earlier = existing.find((s) => s.id !== tail.id)!;
  async function rewind() {
    await db().query("UPDATE doctor_calendars SET published_through=$3::date-1 WHERE workspace_id=$1 AND doctor_id=$2", [workspace, id, horizon]);
  }
  await db().query("DELETE FROM schedule_slots WHERE workspace_id=$1 AND id=$2", [workspace, tail.id]);
  await rewind();
  const extended = await slotsFor(doctor, id);
  assert.ok(extended.some((s) => localDate(s.starts_at) === horizon && timeLabel(s.starts_at) === "23:30"));
  assert.ok(extended.some((s) => s.id === earlier.id));
  const off = await saveAvailability(doctor, id, saved.revision, { ...draft, daysOff: [horizon, ...draft.daysOff] });
  await rewind();
  await db().query("SELECT medbook_roll_calendars()");
  assert.ok(!(await slotsFor(doctor, id)).some((s) => localDate(s.starts_at) === horizon));
  assert.deepEqual((await availabilityFor(doctor)).calendar, off);
});
