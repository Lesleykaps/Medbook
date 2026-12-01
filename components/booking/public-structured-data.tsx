import { clinicUrl, providerUrl } from "@/lib/booking/search";
import type { DirectoryProfile } from "@/lib/booking/types";
import { publicOrigin, searchable } from "@/lib/discovery/metadata";
import type { PublicationMode } from "@/lib/discovery/publications";

export function PublicStructuredData({
  profile,
  mode,
  practitioner = false,
}: {
  profile: DirectoryProfile;
  mode: PublicationMode;
  practitioner?: boolean;
}) {
  const origin = publicOrigin();
  if (!origin || !searchable(mode)) return null;
  const clinic = {
    "@type": "MedicalClinic",
    name: profile.clinic,
    url: new URL(clinicUrl(profile.clinic_key, "public"), origin).href,
    address: {
      "@type": "PostalAddress",
      addressLocality: profile.city,
      addressCountry: "ZW",
    },
  };
  const data = practitioner
    ? {
        "@type": "Person",
        name: profile.doctor,
        jobTitle: profile.speciality,
        worksFor: clinic,
        url: new URL(providerUrl(profile, "public"), origin).href,
      }
    : clinic;
  const json = JSON.stringify({
    "@context": "https://schema.org",
    ...data,
  }).replace(/</g, "\\u003c");
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: json }}
    />
  );
}
