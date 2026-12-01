import { requireRole } from "@/lib/booking/session";
import { staffClinicName } from "@/lib/booking/store";
import { showProNavigation } from "@/lib/booking/presentation";
import { StaffLayout } from "@/components/booking/staff-layout";

export const metadata = { robots: { index: false, follow: false } };

export default async function Layout({
  children,
}: {
  children: React.ReactNode;
}) {
  const actor = await requireRole("doctor");
  const pro = await showProNavigation();
  return (
    <StaffLayout
      actor={actor}
      pro={pro}
      governance={process.env.MEDBOOK_PLATFORM_ENABLED==="1"}
      clinic={pro ? await staffClinicName(actor) : null}
    >
      {children}
    </StaffLayout>
  );
}
