import Link from "next/link";
import { publicCategories, publicPractitioners, publicSpecialties } from "@/lib/v2/marketplace";
import { PractitionerCard } from "@/components/v2/practitioner-card";

export const dynamic = "force-dynamic";
export default async function Marketplace({ searchParams }: { searchParams: Promise<{ q?: string; category?: string; specialty?: string; sort?: string }> }) {
  const q = await searchParams;
  const [categories, specialties, practitioners] = await Promise.all([publicCategories(), publicSpecialties(), publicPractitioners(q.q || "", q.category || "", q.specialty || "")]);
  const sorted = q.sort === "fee" ? [...practitioners].sort((a,b) => (a.minimum_fee_minor ?? Infinity) - (b.minimum_fee_minor ?? Infinity) || a.public_name.localeCompare(b.public_name)) : practitioners;
  const filtered = Boolean(q.q || q.category || q.specialty);
  return <div className="v2-market">
    <div className="v2-market-hero v2-market-hero-compact"><span className="v2-eyebrow">Find care</span><h1>Find an independent practitioner</h1><p>Explore verified professionals, compare consultation details and choose who is right for you.</p>
      <form className="v2-search" action="/v2/marketplace" method="get"><label>Search by name or profession<input name="q" type="search" defaultValue={q.q || ""} placeholder="Name or profession" /></label>
        <label>Category<select name="category" defaultValue={q.category || ""}><option value="">All categories</option>{categories.map(category => <option key={category.slug} value={category.slug}>{category.name}</option>)}</select></label>
        <label>Specialty<select name="specialty" defaultValue={q.specialty || ""}><option value="">All specialties</option>{specialties.filter(item => !q.category || item.profession_slug === q.category).map(item => <option key={`${item.profession_slug}-${item.slug}`} value={item.slug}>{item.name}</option>)}</select></label>
        <label>Sort by<select name="sort" defaultValue={q.sort === "fee" ? "fee" : "name"}><option value="name">Name</option><option value="fee">Lowest fee</option></select></label>
        <button type="submit">Show results</button></form>
    </div>
    <section aria-labelledby="results-heading"><div className="v2-section-row"><div><h2 id="results-heading">Verified practitioners</h2><p role="status">{sorted.length} {sorted.length === 1 ? "practitioner" : "practitioners"} {filtered ? "matching your search" : "available to explore"}</p></div>{filtered && <Link href="/v2/marketplace">Clear filters</Link>}</div>
      {sorted.length ? <div className="v2-grid">{sorted.map(item => <PractitionerCard practitioner={item} key={item.id} />)}</div> : <div className="v2-empty"><h3>{filtered ? "No practitioners match this search" : "Practitioners are coming soon"}</h3><p>{filtered ? "Try another name, category or specialty." : "Verified independent practitioners will appear here when their profiles are approved and published."}</p>{filtered && <Link href="/v2/marketplace">View all practitioners</Link>}</div>}
    </section>
  </div>;
}
