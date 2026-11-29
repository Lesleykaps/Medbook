import type { DoctorProfile } from "./types";

export type SearchParams = Record<string, string | string[] | undefined>;
export const specialityKey = (name: string) =>
  name.toLowerCase().replace(/\s+/g, "-");
export function searchFields(params: SearchParams) {
  const field = (key: string) => {
    const v = params[key];
    return (Array.isArray(v) ? v[0] : v)?.trim().slice(0, 120) ?? "";
  };
  const speciality = field("speciality"),
    city = field("city");
  return {
    q: field("q"),
    city: city === "Anywhere" ? "" : city,
    speciality: speciality === "general" ? "general-practice" : speciality,
    sort: field("sort"),
  };
}
export function searchDoctors(
  profiles: DoctorProfile[],
  fields: ReturnType<typeof searchFields>,
) {
  const terms = fields.q.toLowerCase().split(/\s+/).filter(Boolean);
  const results = profiles.filter((p) => {
    const content = [
      p.doctor,
      p.discipline,
      p.speciality,
      p.clinic,
      p.city,
      ...p.languages,
    ]
      .join(" ")
      .toLowerCase();
    return (
      terms.every((term) => content.includes(term)) &&
      (!fields.city || p.city.toLowerCase() === fields.city.toLowerCase()) &&
      (!fields.speciality || specialityKey(p.discipline) === fields.speciality)
    );
  });
  if (fields.sort === "fee")
    results.sort(
      (a, b) => a.fee_cents - b.fee_cents || a.doctor.localeCompare(b.doctor),
    );
  if (fields.sort === "soonest")
    results.sort(
      (a, b) =>
        (a.next_open ?? "z").localeCompare(b.next_open ?? "z") ||
        a.doctor.localeCompare(b.doctor),
    );
  return results;
}
