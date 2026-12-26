import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AuthCard } from "@/components/v2/auth-card";
import { AppointmentDetail } from "@/components/v2/appointment-detail";
import { appointmentHistory, authorizedAppointment, availableSlots } from "@/lib/v2/booking";
import { dayInHarare } from "@/lib/v2/booking-view";
import { authTransaction } from "@/lib/v2/runtime";
export const dynamic = "force-dynamic";
export default async function PractitionerAppointment({ params, searchParams }: { params: Promise<{ reference: string }>;
  searchParams: Promise<{ day?: string; updated?: string; error?: string }> }) {
  const token = (await cookies()).get("medbook_v2_session")?.value;
  if (!token) redirect("/signin");
  const { reference } = await params;
  const q = await searchParams;
  let data;
  try { data = await authTransaction(async c => {
    const { appointment: a, practitioner } = await authorizedAppointment(c,reference,token);
    if (!practitioner) throw new Error("wrong role");
    const history = await appointmentHistory(c,a.id);
    const day = q.day || dayInHarare(1);
    let slots: { startsAt: string }[] = [];
    if (["pending","confirmed"].includes(a.status)) try { slots = (await availableSlots(c,a.slug,a.service_id,day,a.id,Number(a.policy_snapshot.durationMinutes))).slots; } catch { /* existing visit remains readable */ }
    return { appointment: a, history, day, slots };
  }); } catch { redirect("/v2/pro/appointments"); }
  return <AuthCard wide eyebrow="MedBook Pro" title="Appointment details" description="Review the appointment, decisions and history.">
    <AppointmentDetail {...data} role="practitioner" updated={q.updated} error={q.error} />
  </AuthCard>;
}
