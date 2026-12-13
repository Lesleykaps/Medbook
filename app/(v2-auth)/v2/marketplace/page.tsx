import Link from "next/link";
import { publicCategories, publicPractitioners, publicSpecialties } from "@/lib/v2/marketplace";

export const dynamic = "force-dynamic";
export default async function Marketplace({ searchParams }: { searchParams: Promise<{ q?: string; category?: string; specialty?: string }> }) {
  const q = await searchParams;
  const [categories, specialties, practitioners] = await Promise.all([publicCategories(), publicSpecialties(), publicPractitioners(q.q || "", q.category || "", q.specialty || "")]);
  return <div className="v2-market">
    <div className="v2-market-hero"><span className="v2-eyebrow">Care on your terms</span><h1>Find an independent practitioner</h1><p>Explore verified professionals, compare consultation details and choose who is right for you.</p>
      <form className="v2-search" action="/v2/marketplace" method="get"><label>Search by name or profession<input name="q" type="search" defaultValue={q.q || ""} placeholder="Name or profession" /></label>
        <label>Category<select name="category" defaultValue={q.category || ""}><option value="">All categories</option>{categories.map(category => <option key={category.slug} value={category.slug}>{category.name}</option>)}</select></label>
        <label>Specialty<select name="specialty" defaultValue={q.specialty || ""}><option value="">All specialties</option>{specialties.filter(item => !q.category || item.profession_slug === q.category).map(item => <option key={`${item.profession_slug}-${item.slug}`} value={item.slug}>{item.name}</option>)}</select></label>
        <button type="submit">Search practitioners</button></form>
    </div>
    <section aria-labelledby="results-heading"><h2 id="results-heading">Verified practitioners</h2>
      {practitioners.length ? <div className="v2-grid">{practitioners.map(item => <article className="v2-listing" key={item.id}>
        <span className="v2-eyebrow">{item.profession_name}</span><h3>{item.public_name}</h3><p>{item.title}</p>
        <p>{item.biography.slice(0,180)}{item.biography.length > 180 ? "…" : ""}</p>
        {item.minimum_fee_minor !== null && <p>Consultations from {item.currency} {(item.minimum_fee_minor / 100).toFixed(2)}</p>}
        <Link href={`/v2/practitioners/${item.slug}`}>View profile</Link>
      </article>)}</div> : <div className="v2-empty"><h3>No practitioners match this search</h3><p>Try another name or category. Only approved and currently entitled practitioners appear here.</p></div>}
    </section>
  </div>;
}
