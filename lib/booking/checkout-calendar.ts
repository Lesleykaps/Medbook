import { dayKey, type Slot } from "./types";

export type CheckoutSlot = { id: string; startsAt: number; state: Slot["state"] };
export type CheckoutDay = { label: string; slots: CheckoutSlot[] };

// slotsFor returns chronological times. Group them once before sending the calendar to the phone.
export function checkoutCalendar(slots: readonly Slot[]): CheckoutDay[] {
  const days: CheckoutDay[] = [];
  let day: CheckoutDay | undefined;
  for (const slot of slots) {
    const startsAt = Date.parse(slot.starts_at);
    const label = dayKey(startsAt);
    if (day?.label !== label) {
      day = { label, slots: [] };
      days.push(day);
    }
    day.slots.push({ id: slot.id, startsAt, state: slot.state });
  }
  return days;
}
