import Link from "next/link";
import type { PractitionerCard as Practitioner } from "@/lib/v2/marketplace";

export function PractitionerCard({ practitioner }: { practitioner: Practitioner }) {
  const initials = practitioner.public_name.split(/\s+/).map(part => part[0]).slice(0, 2).join("").toUpperCase();
  return <article className="v2-practitioner-card">
    <div className="v2-practitioner-card-head"><span className="v2-avatar" aria-hidden="true">{initials}</span><span className="v2-badge">Verified practitioner</span></div>
    <p className="v2-card-category">{practitioner.profession_name}</p>
    {practitioner.city && <p>Consulting in {practitioner.city}</p>}
    <h3><Link href={`/v2/practitioners/${practitioner.slug}`}>{practitioner.public_name}</Link></h3>
    <p className="v2-card-title">{practitioner.title}</p>
    <p className="v2-card-bio">{practitioner.biography.slice(0, 140)}{practitioner.biography.length > 140 ? "…" : ""}</p>
    <div className="v2-practitioner-card-foot"><span>{practitioner.minimum_fee_minor !== null && practitioner.currency ? `From ${practitioner.currency} ${(practitioner.minimum_fee_minor / 100).toFixed(2)}` : "See services and fees"}</span><Link href={`/v2/practitioners/${practitioner.slug}`}>View profile <span aria-hidden="true">→</span></Link></div>
  </article>;
}
