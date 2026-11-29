import { revalidatePath } from "next/cache";
import { handlePaynowResult } from "@/lib/payments/notification";
import { signalBookingWorker } from "@/lib/booking/queue";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const response = await handlePaynowResult(request);
  if (response.ok) {
    await signalBookingWorker();
    revalidatePath("/", "layout");
  }
  return response;
}
