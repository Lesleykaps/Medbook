"use server";
import { cookies, headers } from "next/headers";
import {
  accessOrigin,
  cookieName,
  sessionCookieOptions,
} from "@/lib/booking/session";
import {
  beginStaffFactor,
  verifyStaffFactor,
  requireAdminMfa,
} from "@/lib/booking/staff-mfa";
import { BookingError } from "@/lib/booking/operations";
export type SecurityResult = {
  error?: string;
  secret?: string;
  codes?: string[];
  done?: boolean;
  required?: boolean;
};
export async function staffSecurity(
  previous: SecurityResult,
  form: FormData,
): Promise<SecurityResult> {
  const h = await headers(),
    origin = accessOrigin(h.get("host"), h.get("origin"));
  if (!origin) return { error: "Reopen sign-in security in this browser." };
  const jar = await cookies(),
    token = jar.get(cookieName)?.value ?? "";
  try {
    const intent = form.get("intent");
    if (intent === "begin") return { secret: await beginStaffFactor(token) };
    if (intent === "require") {
      await requireAdminMfa(token);
      return { required: true };
    }
    if (intent !== "verify") return { error: "Choose a sign-in action." };
    const result = await verifyStaffFactor(
      token,
      String(form.get("code") ?? "").trim(),
    );
    if (!result)
      return {
        error:
          "Check the code or sign in again. Repeated attempts temporarily pause verification.",
      };
    jar.set(cookieName, result.token, sessionCookieOptions(origin));
    return { codes: result.codes, done: true };
  } catch (error) {
    if (error instanceof BookingError) return { error: error.message };
    throw error;
  }
}
