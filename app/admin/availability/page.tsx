import { StaffAvailability } from "@/components/booking/staff-availability";
import { requireRole } from "@/lib/booking/session";

export const metadata = { title: "Clinic availability | MedBook Pro" };

export default async function Page({ searchParams }: { searchParams: Promise<{ doctor?: string }> }) {
  const [actor, params] = await Promise.all([requireRole("admin"), searchParams]);
  return <StaffAvailability actor={actor} doctor={params.doctor} />;
}
