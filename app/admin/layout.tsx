import { requireRole } from "@/lib/booking/session";
import { staffClinicName } from "@/lib/booking/store";
import { showProNavigation } from "@/lib/booking/presentation";
import { StaffLayout } from "@/components/booking/staff-layout";
import { billingLinks } from "@/lib/billing/access";
import { reportsEnabled } from "@/lib/practice/reports";

export const metadata = { robots: { index: false, follow: false } };

export default async function Layout({
  children,
}: {
  children: React.ReactNode;
}) {
  const actor = await requireRole("admin");
  const [pro,billing] = await Promise.all([showProNavigation(),billingLinks(actor)]);
  return (
    <StaffLayout
      actor={actor}
      pro={pro}
      reports={reportsEnabled()}
      governance={process.env.MEDBOOK_PLATFORM_ENABLED==="1"}
      billing={billing}
      clinic={pro ? await staffClinicName(actor) : null}
    >
      {children}
    </StaffLayout>
  );
}
