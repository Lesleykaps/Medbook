import type { PublicationMode } from "./publications";
import { publicOrigin } from "./metadata";
import { localPreview } from "../booking/session";

export function bookingShareOrigin(mode: PublicationMode, host: string | null) {
  if (mode === "review" && localPreview(host) && !process.env.VERCEL) {
    try {
      return new URL("http://" + host);
    } catch {
      return null;
    }
  }
  if (mode !== "published" || (process.env.VERCEL_ENV === "preview" && !process.env.MEDBOOK_PUBLIC_ORIGIN)) {
    return null;
  }
  return publicOrigin();
}

export function publicBookingLinks(origin: URL, clinic: string, doctor: string) {
  const path = "/clinics/" + encodeURIComponent(clinic) + "/" + encodeURIComponent(doctor);
  const booking = new URL(path + "/book", origin).href;
  return { booking, download: booking.length <= 2048 ? path + "/booking-qr" : null };
}
