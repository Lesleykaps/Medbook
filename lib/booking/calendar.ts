export const weekdays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;

export type WeeklyPeriod = { weekday: number; start: number; end: number };
export type AvailabilityDraft = { weekly: WeeklyPeriod[]; daysOff: string[] };
export type CalendarSnapshot = AvailabilityDraft & {
  today: string;
  revision: number;
  conflicts: { reference: string; starts_at: string; status: "confirmed" | "awaiting_payment" | "pending_review" }[];
};

export function timeLabel(minute: number) {
  return String(Math.floor(minute / 60)).padStart(2, "0") + ":" + String(minute % 60).padStart(2, "0");
}

export function sortPeriods(periods: WeeklyPeriod[]) {
  return [...periods].sort((a, b) => a.weekday - b.weekday || a.start - b.start);
}

export function availabilityProblem(draft: AvailabilityDraft, today: string) {
  if (!draft || !Array.isArray(draft.weekly) || !Array.isArray(draft.daysOff))
    return "Enter weekly hours and days off.";
  for (const period of draft.weekly) {
    if (!period || !Number.isInteger(period.weekday) || period.weekday < 1 || period.weekday > 7)
      return "Choose a day of the week for each period.";
    if (![period.start, period.end].every((v) => Number.isInteger(v) && v >= 0 && v <= 1440 && v % 30 === 0))
      return "Use half-hour increments for weekly hours.";
    if (period.end <= period.start)
      return weekdays[period.weekday - 1] + " hours must end after they start.";
  }
  const sorted = sortPeriods(draft.weekly);
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i].weekday === sorted[i - 1].weekday && sorted[i].start < sorted[i - 1].end)
      return weekdays[sorted[i].weekday - 1] + " has overlapping hours.";
  }
  for (const day of draft.daysOff) {
    if (typeof day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return "Choose a valid date for each day off.";
    const date = new Date(day + "T00:00:00Z");
    if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== day)
      return "Choose a valid date for each day off.";
    if (day < today) return "A day off must be today or later in Harare.";
  }
  if (new Set(draft.daysOff).size !== draft.daysOff.length) return "Each day off can be added once.";
  return null;
}
