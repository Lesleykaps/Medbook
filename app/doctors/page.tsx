import { Suspense } from "react";
import { Navbar } from "@/components/layout/navbar";
import { Footer } from "@/components/layout/footer";
import { SearchResults } from "@/components/doctors/search-results";

export const metadata = {
  title: "Find a doctor — MedBook Zimbabwe",
  description:
    "Search 200+ verified doctors across Zimbabwe by speciality, city, availability and more.",
};

export default function DoctorsPage() {
  return (
    <>
      <Navbar />
      <main className="pt-16 min-h-screen">
        <Suspense fallback={<div className="h-32" />}>
          <SearchResults />
        </Suspense>
      </main>
      <Footer />
    </>
  );
}
