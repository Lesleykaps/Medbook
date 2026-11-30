import { StaffAvailability } from "@/components/booking/staff-availability";
import { requireRole } from "@/lib/booking/session";

export const metadata = { title: "My availability | MedBook Pro" };

export default async function Page() {
  return <StaffAvailability actor={await requireRole("doctor")} />;
}
