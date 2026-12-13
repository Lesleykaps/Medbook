import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AuthCard } from "@/components/v2/auth-card";
import { AppointmentDetail } from "@/components/v2/appointment-detail";
import { appointmentHistory, availableSlots, guestSessionAppointment } from "@/lib/v2/booking";
import { dayInHarare } from "@/lib/v2/booking-view";
import { authTransaction } from "@/lib/v2/runtime";

export const dynamic = "force-dynamic";
export default async function GuestBooking({ searchParams }: { searchParams: Promise<{ day?: string; updated?: string; error?: string }> }) {
  const token = (await cookies()).get("medbook_v2_guest")?.value;
  if (!token) redirect("/v2/guest/recover");
  const q = await searchParams;
  let data;
  try { data = await authTransaction(async c => {
    const appointment = await guestSessionAppointment(c,token);
    const history = await appointmentHistory(c,appointment.id);
    const day = q.day || dayInHarare(1);
    let slots: { startsAt: string }[] = [];
    if (["pending","confirmed"].includes(appointment.status)) try {
      slots = (await availableSlots(c,appointment.slug,appointment.service_id,day,appointment.id,Number(appointment.policy_snapshot.durationMinutes))).slots;
    } catch { /* existing visit remains readable */ }
    return { appointment,history,day,slots };
  }); } catch { redirect("/v2/guest/recover"); }
  return <AuthCard wide eyebrow="Guest appointment" title="Your booking" description="Your private guest session can manage only this appointment.">
    <AppointmentDetail {...data} role="guest" updated={q.updated} error={q.error} />
  </AuthCard>;
}
