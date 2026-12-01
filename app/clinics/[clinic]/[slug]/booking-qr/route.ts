import qrCode from "qrcode-generator";
import { directoryMode } from "@/lib/discovery/context";
import { bookingShareOrigin, publicBookingLinks } from "@/lib/discovery/booking-links";
import { publishedBookingTarget } from "@/lib/discovery/publications";

const downloadHeaders = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "X-Robots-Tag": "noindex",
};

export async function GET(request: Request, { params }: { params: Promise<{ clinic: string; slug: string }> }) {
  const [{ clinic, slug }, mode] = await Promise.all([params, directoryMode()]);
  const origin = bookingShareOrigin(mode, request.headers.get("host"));
  const links = origin ? publicBookingLinks(origin, clinic, slug) : null;
  if (!links?.download || !(await publishedBookingTarget(mode, clinic, slug))) {
    return new Response("Booking link unavailable.", { status: 404, headers: downloadHeaders });
  }
  const qr = qrCode(0, "M");
  qr.addData(links.booking);
  qr.make();
  return new Response(qr.createSvgTag(8, 32), {
    headers: {
      ...downloadHeaders,
      "Content-Type": "image/svg+xml; charset=utf-8",
      "Content-Disposition": 'attachment; filename="medbook-' + encodeURIComponent(slug) + '-booking.svg"',
    },
  });
}
