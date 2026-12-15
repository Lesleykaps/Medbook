import Link from "next/link";
import { practitionersWithSlotsOn, publicCategories, publicCities, publicPractitioners, publicSpecialties } from "@/lib/v2/marketplace";
import { PractitionerCard } from "@/components/v2/practitioner-card";

export const dynamic = "force-dynamic";
export default async function Marketplace({ searchParams }: { searchParams: Promise<{ q?: string; category?: string; specialty?: string; city?: string; currency?: string; maxFee?: string; accepting?: string; day?: string; sort?: string }> }) {
  const q = await searchParams;
  const currency = q.currency === "USD" || q.currency === "ZWL" ? q.currency : q.maxFee ? "USD" : "";
  const [categories, specialties, cities, practitioners] = await Promise.all([publicCategories(), publicSpecialties(), publicCities(),
    publicPractitioners(q.q || "", q.category || "", q.specialty || "", q.city || "", currency, q.maxFee || "", q.accepting === "yes")]);
  const available = q.day ? await practitionersWithSlotsOn(practitioners,q.day) : practitioners;
  const sorted = q.sort === "fee" ? [...available].sort((a,b) => (a.currency || "").localeCompare(b.currency || "") ||
    (a.minimum_fee_minor ?? Infinity) - (b.minimum_fee_minor ?? Infinity) || a.public_name.localeCompare(b.public_name)) : available;
  const filtered = Boolean(q.q || q.category || q.specialty || q.city || currency || q.maxFee || q.accepting || q.day);
  return <div className="v2-market">
    <div className="v2-market-hero v2-market-hero-compact"><span className="v2-eyebrow">Find care</span><h1>Find an independent practitioner</h1><p>Explore verified professionals, compare consultation details and choose who is right for you.</p>
      <form className="v2-search" action="/v2/marketplace" method="get"><label>Search by name or profession<input name="q" type="search" defaultValue={q.q || ""} placeholder="Name or profession" /></label>
        <label>Category<select name="category" defaultValue={q.category || ""}><option value="">All categories</option>{categories.map(category => <option key={category.slug} value={category.slug}>{category.name}</option>)}</select></label>
        <label>Specialty<select name="specialty" defaultValue={q.specialty || ""}><option value="">All specialties</option>{specialties.filter(item => !q.category || item.profession_slug === q.category).map(item => <option key={`${item.profession_slug}-${item.slug}`} value={item.slug}>{item.name}</option>)}</select></label>
        <label>City<select name="city" defaultValue={q.city || ""}><option value="">All cities</option>{cities.map(city => <option key={city} value={city}>{city}</option>)}</select></label>
        <label>Fee currency<select name="currency" defaultValue={currency}><option value="">Any currency</option><option value="USD">USD</option><option value="ZWL">ZWL</option></select></label>
        <label>Maximum consultation fee<input name="maxFee" type="number" min="0" max="1000000" step="0.01" defaultValue={q.maxFee || ""} /></label>
        <label>New patient bookings<select name="accepting" defaultValue={q.accepting === "yes" ? "yes" : ""}><option value="">All profiles</option><option value="yes">Accepting new patients</option></select></label>
        <label>Available on date<input name="day" type="date" defaultValue={q.day || ""} /></label>
        <label>Sort by<select name="sort" defaultValue={q.sort === "fee" ? "fee" : "name"}><option value="name">Name</option><option value="fee">Fee within currency</option></select></label>
        <button type="submit">Show results</button></form>
    </div>
    <section aria-labelledby="results-heading"><div className="v2-section-row"><div><h2 id="results-heading">Verified practitioners</h2><p role="status">{sorted.length} {sorted.length === 1 ? "practitioner" : "practitioners"} {filtered ? "matching your search" : "available to explore"}</p></div>{filtered && <Link href="/v2/marketplace">Clear filters</Link>}</div>
      {sorted.length ? <div className="v2-grid">{sorted.map(item => <PractitionerCard practitioner={item} key={item.id} />)}</div> : <div className="v2-empty"><h3>{filtered ? "No practitioners match this search" : "Practitioners are coming soon"}</h3><p>{filtered ? "Try another name or filter." : "Verified independent practitioners will appear here when their profiles are approved and published."}</p>{filtered && <Link href="/v2/marketplace">View all practitioners</Link>}</div>}
    </section>
  </div>;
}
