import type { ReactNode } from "react";
import "@/app/staff-design.css";
import "./platform.css";
export const metadata = {
  title: { default: "MedBook Admin", template: "%s | MedBook Admin" },
  robots: { index: false, follow: false },
  referrer: "same-origin" as const,
};
export const dynamic = "force-dynamic";
export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
