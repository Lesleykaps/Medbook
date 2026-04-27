"use client";

import { useState } from "react";
import { AdminSidebar } from "./sidebar";
import { AdminTopbar } from "./topbar";
import { ToastProvider } from "../doctor/toast";

export function AdminShell({ children }: { children: React.ReactNode }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  return (
    <ToastProvider>
      <div className="min-h-screen bg-[#09090B]">
        <AdminSidebar
          mobileOpen={mobileOpen}
          onMobileClose={() => setMobileOpen(false)}
        />
        <div className="md:pl-[240px]">
          <AdminTopbar onMenu={() => setMobileOpen(true)} />
          <main className="px-4 md:px-8 py-6 md:py-8">{children}</main>
        </div>
      </div>
    </ToastProvider>
  );
}
