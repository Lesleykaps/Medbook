import { EarningsClient } from "@/components/doctor/earnings/earnings-client";
import { requireDemoStaff } from "@/lib/booking/session";

export const metadata = { title: "Sample earnings | MedBook Pro" };

export default async function EarningsPage() {
  await requireDemoStaff("doctor");
  return <EarningsClient />;
}
