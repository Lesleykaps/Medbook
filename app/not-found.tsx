import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { WorkspaceGate } from "@/components/booking/workspace-gate";

export default function NotFound() {
  return (
    <WorkspaceGate>
      <h1>Page not found</h1>
      <p>The page you’re looking for may have moved.</p>
      <Link className="care-textlink" href="/">
        Return to MedBook <ArrowRight size={17} />
      </Link>
    </WorkspaceGate>
  );
}
