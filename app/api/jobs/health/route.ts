import { poolFor } from "@/lib/booking/database";
import { bookingWorkerHealth, monitorAuthorized } from "@/lib/booking/worker-health";

export const maxDuration = 15;
const headers = { "Cache-Control": "private, no-store" };
export async function GET(request: Request) {
  if (process.env.MEDBOOK_WORKER_MONITOR_ENABLED !== "1")
    return new Response(null, { status: 404, headers });
  if (!monitorAuthorized(request.headers.get("authorization"), process.env.MEDBOOK_WORKER_MONITOR_SECRET))
    return new Response(null, { status: 401, headers });
  if (process.env.MEDBOOK_WORKER_MODE !== "queue")
    return Response.json({ status: "unavailable" }, { status: 503, headers });
  try {
    const health = await bookingWorkerHealth(poolFor(process.env.MEDBOOK_WORKER_DATABASE_URL));
    return Response.json(health, { status: health.status === "healthy" ? 200 : 503, headers });
  } catch {
    console.error("Booking worker health check failed.");
    return Response.json({ status: "unavailable" }, { status: 503, headers });
  }
}
