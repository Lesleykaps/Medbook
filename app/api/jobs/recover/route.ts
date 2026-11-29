import { timingSafeEqual } from "node:crypto";
import { processBookingQueue } from "@/lib/booking/queue";

export const maxDuration = 120;
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from("Bearer " + (secret ?? ""));
  if (
    !secret ||
    given.length !== expected.length ||
    !timingSafeEqual(given, expected)
  )
    return new Response(null, { status: 401 });
  if (process.env.MEDBOOK_WORKER_MODE !== "queue")
    return new Response(null, { status: 503 });
  await processBookingQueue();
  return new Response(null, {
    status: 204,
    headers: { "Cache-Control": "no-store" },
  });
}
