import { poolFor } from "@/lib/booking/database";
import { resendBookingReceipt } from "@/lib/booking/resend-receipts";

export const maxDuration = 15;

export function POST(request: Request) {
  return resendBookingReceipt(request, process.env, () => poolFor(process.env.MEDBOOK_WORKER_DATABASE_URL));
}
