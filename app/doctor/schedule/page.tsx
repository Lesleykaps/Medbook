import { requireRole } from "@/lib/booking/session";
import { workspaceFor } from "@/lib/booking/store";
import { DoctorSchedule } from "@/components/booking/staff";

export const metadata = { title: "My schedule | MedBook Pro" };

export default async function Page({ searchParams }: { searchParams: Promise<{ ref?: string }> }) {
  const actor = await requireRole("doctor");
  const params=await searchParams;
  const data=await workspaceFor(actor,params.ref);
  return <DoctorSchedule key={params.ref} data={data} focus={params.ref} />;
}
