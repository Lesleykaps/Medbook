import { Suspense } from "react";
import { notFound } from "next/navigation";
import { Navbar } from "@/components/layout/navbar";
import { Footer } from "@/components/layout/footer";
import { getDoctorBySlug, doctors } from "@/lib/data";
import { ProfileHeader } from "@/components/doctors/profile/profile-header";
import { ProfileTabs } from "@/components/doctors/profile/profile-tabs";

export function generateStaticParams() {
  return doctors.map((d) => ({ slug: d.slug }));
}

export function generateMetadata({ params }: { params: { slug: string } }) {
  const d = getDoctorBySlug(params.slug);
  if (!d) return { title: "Doctor not found — MedBook" };
  return {
    title: `${d.name} — ${d.speciality} | MedBook Zimbabwe`,
    description: d.bio,
  };
}

export default function DoctorProfilePage({
  params,
}: {
  params: { slug: string };
}) {
  const doctor = getDoctorBySlug(params.slug);
  if (!doctor) notFound();

  return (
    <>
      <Navbar />
      <main className="pt-24 pb-20 min-h-screen">
        <div className="max-w-6xl mx-auto px-6 space-y-6">
          <ProfileHeader doctor={doctor} />
          <Suspense fallback={<div className="h-32" />}>
            <ProfileTabs doctor={doctor} />
          </Suspense>
        </div>
      </main>
      <Footer />
    </>
  );
}
