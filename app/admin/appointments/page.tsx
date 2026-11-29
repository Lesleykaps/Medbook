import { requireRole } from "@/lib/booking/session";
import { visitsFor } from "@/lib/booking/store";
import { AdminAppointments } from "@/components/booking/staff";

export const metadata = { title: "Appointments | MedBook Admin" };

export default async function Page({ searchParams }: { searchParams: Promise<{ ref?: string }> }) {
  const actor = await requireRole("admin");
  const [visits, params] = await Promise.all([visitsFor(actor), searchParams]);
  return <AdminAppointments key={params.ref} visits={visits} focus={params.ref} demo={actor.demo} />;
}
