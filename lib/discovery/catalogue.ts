import type { DirectoryProfile } from "../booking/types";

export function clinicsFrom(profiles: DirectoryProfile[]) {
  const clinics = new Map<
    string,
    { key: string; name: string; city: string; providers: DirectoryProfile[] }
  >();
  for (const p of profiles) {
    const clinic = clinics.get(p.clinic_key) ?? {
      key: p.clinic_key,
      name: p.clinic,
      city: p.city,
      providers: [],
    };
    clinic.providers.push(p);
    clinics.set(p.clinic_key, clinic);
  }
  return [...clinics.values()].sort(
    (a, b) =>
      a.name.localeCompare(b.name) ||
      a.city.localeCompare(b.city) ||
      a.key.localeCompare(b.key),
  );
}

export function disciplinesFrom(profiles: DirectoryProfile[]) {
  return [...new Set(profiles.map((p) => p.discipline))].sort((a, b) =>
    a.localeCompare(b),
  );
}
