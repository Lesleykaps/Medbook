import { NextRequest } from "next/server";
import { ZodError } from "zod";
import { authTransaction } from "@/lib/v2/runtime";
import { availableSlots, BookingError, expireRequests } from "@/lib/v2/booking";

export const runtime = "nodejs";
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  try {
    const result = await authTransaction(async c => {
      await expireRequests(c);
      return availableSlots(c,searchParams.get("slug") || "",searchParams.get("service") || "",searchParams.get("day") || "");
    });
    return Response.json({ slots: result.slots, service: { name: result.offering.name,
      durationMinutes: result.offering.duration_minutes, feeMinor: result.offering.fee_minor,
      currency: result.offering.currency, confirmationMode: result.offering.confirmation_mode } },
      { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof BookingError || error instanceof ZodError) return Response.json({ slots: [] },{ status: 404, headers: { "Cache-Control": "no-store" } });
    return new Response("Availability is temporarily unavailable.",{ status: 503 });
  }
}
