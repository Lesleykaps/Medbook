import type { DirectoryProfile } from "./types";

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
    ...(field("language") && { language: field("language") }),
    ...(field("aid") && { aid: field("aid") }),
    ...(/^[0-9]{1,5}$/.test(field("maxFee")) && { maxFee: field("maxFee") }),
    ...(field("when") === "week" && { when: "week" }),
    city: city === "Anywhere" ? "" : city,
    speciality: speciality === "general" ? "general-practice" : speciality,
    sort: ["fee", "soonest"].includes(field("sort")) ? field("sort") : "",
  };
}
export function searchDoctors<T extends DirectoryProfile>(
  profiles: T[],
  fields: ReturnType<typeof searchFields>,
) {
  const terms = fields.q.toLowerCase().split(/\s+/).filter(Boolean);
  const weekEnd = Date.now() + 7 * 86400000;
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
      (!fields.language ||
        p.languages.some(
          (l) => l.toLowerCase() === fields.language?.toLowerCase(),
        )) &&
      (!fields.aid ||
        p.medical_aid?.some(
          (l) => l.toLowerCase() === fields.aid?.toLowerCase(),
        )) &&
      (!fields.maxFee ||
        (p.currency === "USD" && p.fee_cents <= Number(fields.maxFee) * 100)) &&
      (!fields.when ||
        (p.next_open !== null && Date.parse(p.next_open) <= weekEnd)) &&
      (!fields.city || p.city.toLowerCase() === fields.city.toLowerCase()) &&
      (!fields.speciality || specialityKey(p.discipline) === fields.speciality)
    );
  });
  if (fields.sort === "fee")
    results.sort(
      (a, b) => a.fee_cents - b.fee_cents || a.doctor.localeCompare(b.doctor),
    );
  else
    results.sort(
      (a, b) =>
        (a.next_open ?? "z").localeCompare(b.next_open ?? "z") ||
        a.doctor.localeCompare(b.doctor),
    );
  return results;
}

export type DirectoryFields = ReturnType<typeof searchFields>;
export const doctorsPerPage = 6;

export function directoryPage(value: SearchParams["page"]) {
  const raw = Array.isArray(value) ? value[0] : value;
  const page = Number(raw);
  return Number.isSafeInteger(page) && page > 0 ? page : 1;
}

export type DirectoryScope = "workspace" | "public";

export function directoryOrigin(value: SearchParams["from"]) {
  return value === "clinic" || value === "clinic-results" || value === "results"
    ? value
    : undefined;
}

type DirectoryOrigin = ReturnType<typeof directoryOrigin>;

export function directoryQuery(
  fields: DirectoryFields,
  page = 1,
  from?: DirectoryOrigin,
) {
  const params = new URLSearchParams();
  for (const key of [
    "q",
    "city",
    "speciality",
    "sort",
    "language",
    "aid",
    "maxFee",
    "when",
  ] as const) {
    if (fields[key]) params.set(key, fields[key]);
  }
  if (page > 1) params.set("page", String(page));
  if (from) params.set("from", from);
  return params.size ? "?" + params : "";
}

export function resultsUrl(
  fields: DirectoryFields,
  page = 1,
  scope: DirectoryScope = "workspace",
) {
  return (
    (scope === "public" ? "/find-care" : "/doctors") +
    directoryQuery(fields, page)
  );
}

export function directoryUrl(
  fields: DirectoryFields,
  page = 1,
  slug?: string,
  booking = false,
  from?: DirectoryOrigin,
) {
  if (!slug) return resultsUrl(fields, page);
  return (
    "/doctors/" +
    encodeURIComponent(slug) +
    (booking ? "/book" : "") +
    directoryQuery(fields, page, from)
  );
}

export function clinicUrl(key: string, scope: DirectoryScope) {
  return (
    (scope === "public" ? "/clinics/" : "/clinics/workspace/") +
    encodeURIComponent(key)
  );
}

export function providerUrl(
  p: Pick<DirectoryProfile, "slug" | "clinic_key">,
  scope: DirectoryScope,
  fields = searchFields({}),
  page = 1,
  from?: DirectoryOrigin,
) {
  if (scope === "workspace")
    return directoryUrl(fields, page, p.slug, false, from);
  return (
    clinicUrl(p.clinic_key, scope) +
    "/" +
    encodeURIComponent(p.slug) +
    directoryQuery(fields, page, from)
  );
}

export function resultId(
  p: Pick<DirectoryProfile, "slug" | "clinic_key">,
  scope: DirectoryScope,
) {
  return "result-" + (scope === "public" ? p.clinic_key + "--" : "") + p.slug;
}
