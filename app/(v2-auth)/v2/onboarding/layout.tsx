import { WorkspaceFrame } from "@/components/v2/workspace-frame";
export default function OnboardingLayout({ children }: { children: React.ReactNode }) {
  return <WorkspaceFrame area="pro">{children}</WorkspaceFrame>;
}
