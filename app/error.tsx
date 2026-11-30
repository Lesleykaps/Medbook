"use client";
import { WorkspaceGate } from "@/components/booking/workspace-gate";
import { Button } from "@/components/ui/foundations";
export default function ErrorPage({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <WorkspaceGate>
      <h1>This page couldn’t load</h1>
      <p>
        Check your connection and try again. If you were making a booking, check
        My appointments before submitting again.
      </p>
      <Button onClick={reset}>Try again</Button>
    </WorkspaceGate>
  );
}
