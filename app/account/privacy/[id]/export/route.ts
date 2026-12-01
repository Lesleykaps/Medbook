import { sessionActor } from "@/lib/booking/session";
import { exportPatientDiary } from "@/lib/booking/patient-export";
import { BookingError } from "@/lib/booking/operations";
export const dynamic = "force-dynamic";
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const headers = {
    "Cache-Control": "private, no-store, max-age=0",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
  };
  const actor = await sessionActor();
  if (!actor || actor.role !== "patient")
    return new Response(null, { status: actor ? 403 : 401, headers });
  try {
    const diary = await exportPatientDiary(actor, (await params).id);
    return Response.json(diary, {
      headers: {
        ...headers,
        "Content-Disposition":
          'attachment; filename="medbook-appointments.json"',
      },
    });
  } catch (error) {
    if (error instanceof BookingError)
      return new Response(null, { status: 404, headers });
    throw error;
  }
}
