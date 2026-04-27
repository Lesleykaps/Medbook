"use client";

import { useState } from "react";
import { DoctorSidebar } from "./sidebar";
import { DoctorTopbar } from "./topbar";
import { ToastProvider } from "./toast";

export function DashboardShell({
  title,
  children,
}: {
  title?: string;
  children: React.ReactNode;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  return (
    <ToastProvider>
      <div className="min-h-screen bg-[#09090B]">
        <DoctorSidebar
          mobileOpen={mobileOpen}
          onMobileClose={() => setMobileOpen(false)}
        />
        <div className="md:pl-[240px]">
          <DoctorTopbar onMenu={() => setMobileOpen(true)} title={title} />
          <main className="px-4 md:px-8 py-6 md:py-8">{children}</main>
        </div>
      </div>
    </ToastProvider>
  );
}
