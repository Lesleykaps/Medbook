import { WorkspaceGate } from "@/components/booking/workspace-gate";
import { ActionLink } from "@/components/ui/foundations";
export default function NotFound() {
  return (
    <WorkspaceGate>
      <h1>Page not found</h1>
      <p>This page may have moved or the link may have expired.</p>
      <ActionLink href="/">Return to MedBook</ActionLink>
    </WorkspaceGate>
  );
}
