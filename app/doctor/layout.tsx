import { DashboardShell } from "@/components/doctor/dashboard-shell";

export const metadata = {
  title: "Doctor Dashboard — MedBook Zimbabwe",
};

export default function DoctorLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <DashboardShell>{children}</DashboardShell>;
}
