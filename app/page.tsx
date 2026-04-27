import { Navbar } from "@/components/layout/navbar";
import { Footer } from "@/components/layout/footer";
import { Hero } from "@/components/home/hero";
import { TrustStats } from "@/components/home/trust-stats";
import { HowItWorks } from "@/components/home/how-it-works";
import { FeaturedDoctors } from "@/components/home/featured-doctors";
import { SpecialitiesGrid } from "@/components/home/specialities-grid";
import { Testimonials } from "@/components/home/testimonials";
import { CTA } from "@/components/home/cta";

export default function HomePage() {
  return (
    <>
      <Navbar />
      <main className="relative">
        <Hero />
        <TrustStats />
        <HowItWorks />
        <FeaturedDoctors />
        <SpecialitiesGrid />
        <Testimonials />
        <CTA />
      </main>
      <Footer />
    </>
  );
}
