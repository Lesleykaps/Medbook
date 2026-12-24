import Image from "next/image";
import Link from "next/link";
import { medbookProPlan, publicCategories, publicPractitioners } from "@/lib/v2/marketplace";
import { PractitionerCard } from "@/components/v2/practitioner-card";

export const dynamic = "force-dynamic";
export const metadata = { title: "MedBook | Find independent care", description: "Explore verified independent healthcare practitioners in Zimbabwe." };
export default async function HomePage() {
  const [categories, practitioners, plan] = await Promise.all([publicCategories(), publicPractitioners(), medbookProPlan()]);
  return <div className="v2-shell">
    <nav className="v2-nav" aria-label="MedBook"><Link href="/"><Image src="/brand/wordmark.svg" alt="MedBook" width={132} height={35} /></Link>
      <div className="v2-links"><Link href="/v2/marketplace">Find care</Link><Link href="/pro">MedBook Pro</Link><Link href="/signin">Sign in</Link><Link className="v2-nav-action" href="/register">Create account</Link></div>
    </nav>
    <main id="main-content" tabIndex={-1} className="v2-main"><div className="v2-market">
      <section className="v2-market-hero v2-home-hero"><span className="v2-eyebrow">Independent healthcare in Zimbabwe</span>
        <h1>Find the right care, with confidence.</h1><p>Explore verified independent practitioners. Compare services and fees, then choose a time that works for you.</p>
        <form className="v2-search" action="/v2/marketplace" method="get"><label>Who are you looking for?<input name="q" type="search" placeholder="Practitioner name or profession" /></label><button type="submit">Find a practitioner</button></form>
      </section>
      <section aria-labelledby="categories-heading"><h2 id="categories-heading">Explore care by category</h2>
        <div className="v2-categories">{categories.map(category => <Link key={category.slug} href={`/v2/marketplace?category=${encodeURIComponent(category.slug)}`}>{category.name} <span aria-hidden="true">→</span></Link>)}</div>
      </section>
      <section aria-labelledby="featured-heading"><div className="v2-section-row"><div><span className="v2-eyebrow">Discover care</span><h2 id="featured-heading">Verified practitioners</h2></div><Link href="/v2/marketplace">Browse all practitioners <span aria-hidden="true">→</span></Link></div>
        {practitioners.length ? <div className="v2-grid">{practitioners.slice(0,6).map(item => <PractitionerCard practitioner={item} key={item.id} />)}</div> : <div className="v2-empty"><h3>Care is coming to MedBook</h3><p>Verified practitioners will appear here when their profiles are approved and published.</p><Link href="/v2/marketplace">Explore the marketplace</Link></div>}
      </section>
      <section className="v2-how-it-works" aria-labelledby="how-heading"><div><span className="v2-eyebrow">Simple from start to finish</span><h2 id="how-heading">How booking works</h2></div><ol><li><strong>Explore</strong><span>Compare verified practitioners and their consultation fees.</span></li><li><strong>Choose</strong><span>Select a service and an available time.</span></li><li><strong>Book</strong><span>Continue as a guest or sign in. Keep your booking reference to manage your visit.</span></li></ol><Link href="/v2/guest/recover">Already booked? Find your booking</Link></section>
      <section className="v2-home-cta"><div><span className="v2-eyebrow">For independent practitioners</span><h2>Run your practice with MedBook Pro</h2><p>Present your services, manage availability and review appointment requests in one professional workspace.{plan && ` A ${plan.trial_days}-day trial begins at first eligible publication, followed by ${plan.currency} ${(plan.amount_minor / 100).toFixed(2)} per month.`}</p></div><Link className="v2-button" href="/pro">Explore MedBook Pro</Link></section>
      <footer className="v2-public-footer"><div><Image src="/brand/wordmark.svg" alt="MedBook" width={120} height={32} /><p>Independent care, made easier to find.</p></div><nav aria-label="Footer"><Link href="/v2/marketplace">Find care</Link><Link href="/v2/guest/recover">Find my booking</Link><Link href="/pro">MedBook Pro</Link><Link href="/signin">Sign in</Link><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link><Link href="/accessibility">Accessibility</Link><Link href="/contact">Help</Link></nav></footer>
    </div></main>
  </div>;
}
