export type ChangePolicy = {
  move_notice_minutes: number | null;
  cancel_notice_minutes: number;
};
export const originalChangePolicy: ChangePolicy = {
  move_notice_minutes: null,
  cancel_notice_minutes: 0,
};
export function noticePeriod(minutes: number) {
  if (minutes % 1440 === 0 && minutes >= 1440)
    return minutes / 1440 + " day" + (minutes === 1440 ? "" : "s");
  if (minutes % 60 === 0 && minutes >= 60)
    return minutes / 60 + " hour" + (minutes === 60 ? "" : "s");
  return minutes + " minute" + (minutes === 1 ? "" : "s");
}
export function changeTerms(policy: ChangePolicy) {
  const window = (value: number) =>
    value === 0
      ? "before the visit starts"
      : "at least " + noticePeriod(value) + " before the visit";
  return {
    move:
      policy.move_notice_minutes === null
        ? "Contact the clinic to reschedule."
        : "Reschedule " + window(policy.move_notice_minutes) + ".",
    cancel: "Cancel " + window(policy.cancel_notice_minutes) + ".",
  };
}
export function withinChangeWindow(
  startsAt: string,
  minutes: number | null,
  asOf: string,
) {
  const remaining = Date.parse(startsAt) - Date.parse(asOf);
  return minutes !== null && remaining > 0 && remaining >= minutes * 60000;
}
export const policyKey = (p: ChangePolicy) =>
  [p.move_notice_minutes ?? "clinic", p.cancel_notice_minutes].join("/");
