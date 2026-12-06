import Link from "next/link";
import { cookies, headers } from "next/headers";
import { WorkspaceGate } from "@/components/booking/workspace-gate";
import { NativePostButton, NativePostForm } from "@/components/ui/native-post-form";
import { appointmentStatusLabels, visitTime } from "@/lib/booking/types";
import {
  guestBookingFor,
  guestRecoveryCookie,
  guestRecoveryMail,
  guestRecoveryPath,
} from "@/lib/booking/guest-recovery";

export const metadata = {
  title: "My guest booking | MedBook",
  robots: { index: false, follow: false },
  referrer: "same-origin" as const,
};
export default async function ViewGuestBooking() {
  const visit = guestRecoveryMail((await headers()).get("host"))
    ? await guestBookingFor((await cookies()).get(guestRecoveryCookie)?.value)
    : null;
  return (
    <WorkspaceGate>
      <h1>My guest booking</h1>
      {visit ? (
        <>
          <p><strong>{appointmentStatusLabels[visit.status]}</strong></p>
          <dl>
            <dt>Booking reference</dt><dd>{visit.reference}</dd>
            <dt>Appointment time</dt><dd>{visitTime(visit.starts_at)}</dd>
            <dt>Clinic</dt><dd>{visit.clinic}</dd>
          </dl>
          <p>This view expires after 15 minutes. Contact the clinic to change or cancel your booking.</p>
          <NativePostForm action={guestRecoveryPath + "/session"} className="access-form">
            <input type="hidden" name="mode" value="close" />
            <NativePostButton pendingLabel="Closing booking…">Close private view</NativePostButton>
          </NativePostForm>
        </>
      ) : (
        <>
          <p>This private view isn’t open or has expired.</p>
          <Link className="ui-link" href={guestRecoveryPath}>Request a link</Link>
        </>
      )}
    </WorkspaceGate>
  );
}
