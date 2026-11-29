import { handleCallback } from "@vercel/queue";
import { processBookingQueue } from "@/lib/booking/queue";

export const maxDuration = 120;
const consume = handleCallback(async (_message, metadata) => {
  if (
    metadata.topicName === "medbook-booking-jobs" &&
    process.env.MEDBOOK_WORKER_MODE === "queue"
  )
    await processBookingQueue();
});

export async function POST(request: Request) {
  return consume(request);
}
