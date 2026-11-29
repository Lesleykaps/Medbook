import { AnalyticsClient } from "@/components/admin/analytics/analytics-client";
import { requireDemoStaff } from "@/lib/booking/session";

export const metadata = { title: "Analytics — MedBook Admin" };

export default async function AdminAnalyticsPage() {
  await requireDemoStaff("admin");
  return <AnalyticsClient />;
}
