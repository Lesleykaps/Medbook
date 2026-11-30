import { headers } from "next/headers";
import { loopbackHost } from "./session";

export async function showProNavigation() {
  const setting = process.env.MEDBOOK_PRO_NAVIGATION;
  if (setting === "1" || setting === "0") return setting === "1";
  return !process.env.VERCEL && loopbackHost((await headers()).get("host"));
}
