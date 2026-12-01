import { sessionActor } from "@/lib/booking/session";
import { receptionClinic } from "@/lib/booking/reception";
import { StaffLayout } from "@/components/booking/staff-layout";
import { Notice } from "@/components/ui/foundations";
import "./reception.css";
export const metadata = {
  robots: { index: false, follow: false },
  title: "Reception | MedBook Pro",
};
export default async function Layout({
  children,
}: {
  children: React.ReactNode;
}) {
  const actor = await sessionActor();
  if (!actor || actor.role !== "receptionist") return children;
  const clinic = await receptionClinic(actor);
  return (
    <StaffLayout actor={actor} clinic={clinic?.name ?? null} governance={process.env.MEDBOOK_PLATFORM_ENABLED==="1"} pro>
      {clinic ? (
        children
      ) : (
        <Notice tone="warning">
          Your reception account has no active clinic assignment. Contact your
          clinic administrator.
        </Notice>
      )}
    </StaffLayout>
  );
}
