import { StaffLayout } from "@/components/booking/staff-layout";
import { sessionActor } from "@/lib/booking/session";
import { branchesFor } from "@/lib/practice/access";
import { reportsEnabled } from "@/lib/practice/reports";
import { billingLinks } from "@/lib/billing/access";
import "./practice.css";
export const metadata = {
  title: "Practice operations | MedBook Pro",
  robots: { index: false, follow: false },
};
export default async function Layout({
  children,
}: {
  children: React.ReactNode;
}) {
  const actor = await sessionActor();
  if (!actor || actor.demo || actor.role === "patient") return children;
  const [branches,billing] = await Promise.all([branchesFor(actor),billingLinks(actor)]);
  return (
    <StaffLayout
      actor={actor}
      clinic={branches.length === 1 ? branches[0].name : "Practice workspace"}
      pro
      reports={reportsEnabled()}
      governance={process.env.MEDBOOK_PLATFORM_ENABLED==="1"}
      billing={billing}
    >
      {children}
    </StaffLayout>
  );
}
