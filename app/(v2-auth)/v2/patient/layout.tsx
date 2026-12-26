import { WorkspaceFrame } from "@/components/v2/workspace-frame";
export default function PatientLayout({ children }: { children: React.ReactNode }) {
  return <WorkspaceFrame area="patient">{children}</WorkspaceFrame>;
}
