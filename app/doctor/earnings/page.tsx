import { EarningsClient } from "@/components/doctor/earnings/earnings-client";
import { requireDemoStaff } from "@/lib/booking/session";

export const metadata = { title: "Earnings — MedBook Doctor" };

export default async function EarningsPage() {
  await requireDemoStaff("doctor");
  return <EarningsClient />;
}
