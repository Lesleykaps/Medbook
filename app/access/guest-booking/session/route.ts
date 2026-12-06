import { after, NextRequest, NextResponse } from "next/server";
import { accessOrigin } from "@/lib/booking/session";
import {
  closeGuestBooking,
  guestRecoveryCookie,
  guestRecoveryMail,
  guestRecoveryPath,
  guestViewSeconds,
  openGuestBooking,
  sendGuestRecovery,
} from "@/lib/booking/guest-recovery";

function back(suffix = "") {
  return new NextResponse(null, {
    status: 303,
    headers: {
      Location: guestRecoveryPath + suffix,
      "Cache-Control": "private, no-store",
      "Referrer-Policy": "no-referrer",
    },
  });
}

export async function POST(request: NextRequest) {
  const host = request.headers.get("host");
  const origin = accessOrigin(host, request.headers.get("origin"));
  if (!origin) return new NextResponse(null, { status: 403 });
  if (request.headers.get("content-type")?.split(";")[0] !== "application/x-www-form-urlencoded")
    return new NextResponse(null, { status: 415 });
  if (Number(request.headers.get("content-length")) > 2048)
    return new NextResponse(null, { status: 413 });
  const form = await request.formData();
  const field = (name: string) => String(form.get(name) ?? "");
  const cookie = {
    path: guestRecoveryPath,
    httpOnly: true,
    secure: origin.protocol === "https:",
    sameSite: "strict" as const,
  };
  const current = request.cookies.get(guestRecoveryCookie)?.value;
  const mail = guestRecoveryMail(host);
  switch (field("mode")) {
    case "request": {
      const email = field("email");
      const reference = field("reference");
      if (mail && email.length <= 254 && reference.length <= 32)
        after(async () => {
          try {
            await sendGuestRecovery(email, reference, mail);
          } catch {
            console.error("MedBook guest booking recovery email failed.");
          }
        });
      return back("?sent=1");
    }
    case "open": {
      if (!mail) return back("/open?error=1");
      const token = await openGuestBooking(field("code"));
      if (!token) return back("/open?error=1");
      await closeGuestBooking(current);
      const response = back("/view");
      response.cookies.set(guestRecoveryCookie, token, { ...cookie, maxAge: guestViewSeconds });
      return response;
    }
    case "close": {
      await closeGuestBooking(current);
      const response = back();
      response.headers.set("Clear-Site-Data", '"cache"');
      response.cookies.set(guestRecoveryCookie, "", { ...cookie, maxAge: 0 });
      return response;
    }
    default:
      return new NextResponse(null, { status: 400 });
  }
}
