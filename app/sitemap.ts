import { patientGuides } from "@/lib/discovery/patient-guides";
import { locationKey } from "@/lib/discovery/locations";
import type { MetadataRoute } from "next";
import { clinicUrl, providerUrl } from "@/lib/booking/search";
import { directoryMode } from "@/lib/discovery/context";
import { publicOrigin, crawlableSite } from "@/lib/discovery/metadata";
import { publishedProfiles } from "@/lib/discovery/publications";

export const dynamic = "force-dynamic";
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const origin = publicOrigin(),
    mode = await directoryMode();
  if (!origin || !crawlableSite(mode)) return [];
  const profiles = await publishedProfiles(mode);
  const paths = new Set(["/", "/for-providers", "/pricing", ...Object.keys(patientGuides).map(key => "/" + key)]);
  if (profiles.length)
    for (const key of ["/find-care", "/clinics", "/specialties"])
      paths.add(key);
  for (const profile of profiles) {
    const city = locationKey(profile.city);
    if (city) paths.add("/locations/" + city);
    paths.add(clinicUrl(profile.clinic_key, "public"));
    paths.add(providerUrl(profile, "public"));
  }
  return [...paths].map((path) => ({ url: new URL(path, origin).href }));
}
