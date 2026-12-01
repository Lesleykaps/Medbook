import { notFound } from "next/navigation";
import { requirePractice } from "@/lib/booking/session";
import { platformEnabled } from "@/lib/platform/operations";
import { SupportRequest } from "@/components/platform/support-request";
import "@/app/platform/platform.css";
export const metadata = { title: "Help and complaints | MedBook Pro" };
export default async function Page() {
  if (!platformEnabled()) notFound();
  return <SupportRequest actor={await requirePractice("/practice/support")} />;
}
