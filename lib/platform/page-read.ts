import { notFound, redirect } from "next/navigation";
import { PlatformAccessError } from "./identity";
import { challengePath } from "./auth";
import { BookingError } from "@/lib/booking/operations";
// A saved filter can refer to a practice whose grant has since been withdrawn.
export async function protectedRead<T>(
  path: string,
  read: Promise<T>,
): Promise<T> {
  try {
    return await read;
  } catch (e) {
    if (e instanceof PlatformAccessError && e.code === "mfa")
      redirect(challengePath(path, true));
    if (e instanceof PlatformAccessError && e.code === "session")
      redirect("/platform/access?next=" + encodeURIComponent(path));
    if (e instanceof PlatformAccessError || e instanceof BookingError)
      notFound();
    throw e;
  }
}
