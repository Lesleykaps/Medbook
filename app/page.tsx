import Image from "next/image";
import Link from "next/link";
import { medbookProPlan, publicCategories, publicPractitioners } from "@/lib/v2/marketplace";

export const dynamic = "force-dynamic";
export const metadata = { title: "MedBook | Find independent care", description: "Explore verified independent healthcare practitioners in Zimbabwe." };
export default async function HomePage() {
  const [categories, practitioners, plan] = await Promise.all([publicCategories(), publicPractitioners(), medbookProPlan()]);
  return <div className="v2-shell">
    <nav className="v2-nav" aria-label="MedBook"><Link href="/"><Image src="/brand/wordmark.svg" alt="MedBook" width={132} height={35} /></Link>
      <div className="v2-links"><Link href="/v2/marketplace">Find care</Link><Link href="/pro/signup">For practitioners</Link><Link href="/signin">Sign in</Link><Link href="/register">Create account</Link></div>
    </nav>
    <main id="main-content" tabIndex={-1} className="v2-main"><div className="v2-market">
      <section className="v2-market-hero"><span className="v2-eyebrow">Healthcare in Zimbabwe</span>
        <h1>Find care that fits your life.</h1><p>Compare verified independent practitioners, their services and consultation fees in one place.</p>
        <form className="v2-search" action="/v2/marketplace" method="get"><label>Who are you looking for?<input name="q" type="search" placeholder="Practitioner name or profession" /></label><button type="submit">Find a practitioner</button></form>
      </section>
      <section aria-labelledby="categories-heading"><h2 id="categories-heading">Explore care by category</h2>
        <div className="v2-categories">{categories.map(category => <Link key={category.slug} href={`/v2/marketplace?category=${encodeURIComponent(category.slug)}`}>{category.name} <span aria-hidden="true">→</span></Link>)}</div>
      </section>
      <section aria-labelledby="featured-heading"><div className="v2-section-row"><h2 id="featured-heading">Verified practitioners</h2><Link href="/v2/marketplace">View all</Link></div>
        {practitioners.length ? <div className="v2-grid">{practitioners.slice(0,3).map(item => <article className="v2-listing" key={item.id}>
          <span className="v2-eyebrow">{item.profession_name}</span><h3>{item.public_name}</h3><p>{item.title}</p>
          {item.minimum_fee_minor !== null && <p>Consultations from {item.currency} {(item.minimum_fee_minor / 100).toFixed(2)}</p>}
          <Link href={`/v2/practitioners/${item.slug}`}>View profile</Link>
        </article>)}</div> : <div className="v2-empty"><p>Verified practitioners will appear here when their profiles are approved and published.</p></div>}
      </section>
      <section className="v2-home-cta"><h2>Practise independently with MedBook Pro</h2><p>Create your own workspace, prepare your profile and submit your professional credentials for review.{plan && ` Your ${plan.trial_days}-day trial begins at first eligible publication, followed by ${plan.currency} ${(plan.amount_minor / 100).toFixed(2)} per month.`}</p><Link href="/pro/signup">Create a practitioner account</Link></section>
    </div></main>
  </div>;
}
