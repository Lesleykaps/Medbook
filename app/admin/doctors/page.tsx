import { DoctorsClient } from "@/components/admin/doctors/doctors-client";
import { requireDemoStaff } from "@/lib/booking/session";

export const metadata = { title: "Sample doctor directory | MedBook Pro" };

export default async function AdminDoctorsPage() {
  await requireDemoStaff("admin");
  return <DoctorsClient />;
}
