import { WorkspaceFrame } from "@/components/v2/workspace-frame";
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <WorkspaceFrame area="admin">{children}</WorkspaceFrame>;
}
