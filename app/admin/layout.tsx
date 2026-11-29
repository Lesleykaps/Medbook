import { requireRole } from "@/lib/booking/session";
import { StaffLayout } from "@/components/booking/staff-layout";

export default async function Layout({ children }: { children: React.ReactNode }) {
  const actor = await requireRole("admin");
  return <StaffLayout actor={actor}>{children}</StaffLayout>;
}
