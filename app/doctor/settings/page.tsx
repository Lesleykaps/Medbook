import { SettingsClient } from "@/components/doctor/settings/settings-client";
import { requireDemoStaff } from "@/lib/booking/session";

export const metadata = { title: "Settings — MedBook Doctor" };

export default async function SettingsPage() {
  await requireDemoStaff("doctor");
  return <SettingsClient />;
}
