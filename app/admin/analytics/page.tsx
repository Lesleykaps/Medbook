import { AnalyticsClient } from "@/components/admin/analytics/analytics-client";
import { notFound, redirect } from "next/navigation";
import { PracticeReport } from "@/components/booking/practice-report";
import { reportsEnabled } from "@/lib/practice/reports";
import { requireRole } from "@/lib/booking/session";

export const metadata = { title: "Practice reports | MedBook Pro" };

export default async function AdminAnalyticsPage({
  searchParams,
}: {
  searchParams: Promise<{ days?: string; reference?: string }>;
}) {
  const actor = await requireRole("admin");
  if (actor.demo) return <AnalyticsClient />;
  if (!reportsEnabled()) notFound();
  const q = await searchParams;
  if (q.reference?.trim())
    redirect(
      "/admin/analytics/" +
        encodeURIComponent(q.reference.trim().toUpperCase()),
    );
  const days = Number(q.days);
  return (
    <PracticeReport
      actor={actor}
      days={[7, 30, 90].includes(days) ? days : 30}
    />
  );
}
