import { SettingsClient } from "@/components/doctor/settings/settings-client";
import { requireDemoStaff } from "@/lib/booking/session";

export const metadata = { title: "Sample settings | MedBook Pro" };

export default async function SettingsPage() {
  await requireDemoStaff("doctor");
  return <SettingsClient />;
}
