import { CalendarDays, Layers3 } from "lucide-react";
import { WorkspaceChrome } from "@/components/ui/workspace-chrome";
import { FoundationExamples } from "@/components/ui/foundation-examples";
import { Notice } from "@/components/ui/foundations";
import { LoadingState } from "@/components/ui/loading-state";
import { VisitStatus } from "@/components/booking/visit-status";
import {
  appointmentStatusLabels,
  paymentStatusLabels,
} from "@/lib/booking/types";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Foundations preview | MedBook",
  robots: { index: false, follow: false },
};

export default function FoundationsGallery() {
  const navigation = (
    <>
      <a href="#controls">
        <Layers3 size={18} aria-hidden="true" />
        Form controls
      </a>
      <a href="#states">
        <CalendarDays size={18} aria-hidden="true" />
        Appointment states
      </a>
    </>
  );
  return (
    <WorkspaceChrome
      product="MedBook Admin"
      home="/preview/foundations"
      context="Component gallery"
      roleLabel="Local design preview"
      nav={navigation}
    >
      <div className="gallery">
        <header>
          <h1>Design foundations</h1>
          <p>
            Try the controls and review the status labels used across MedBook.
          </p>
        </header>
        <section id="controls">
          <h2>Form controls</h2>
          <FoundationExamples />
        </section>
        <section id="states">
          <h2>Appointment states</h2>
          <ul className="gallery-chips">
            {(
              Object.keys(
                appointmentStatusLabels,
              ) as (keyof typeof appointmentStatusLabels)[]
            ).map((value) => (
              <li key={value}>
                <VisitStatus value={value} />
              </li>
            ))}
          </ul>
          <h3>Payment states</h3>
          <ul className="gallery-chips">
            {(
              Object.keys(
                paymentStatusLabels,
              ) as (keyof typeof paymentStatusLabels)[]
            ).map((value) => (
              <li key={value}>
                <VisitStatus value={value} />
              </li>
            ))}
          </ul>
        </section>
        <section>
          <h2>Loading and empty states</h2>
          <LoadingState />
          <Notice title="No appointments yet" announce="off">
            Appointments appear here after a booking is confirmed.
          </Notice>
        </section>
      </div>
    </WorkspaceChrome>
  );
}
