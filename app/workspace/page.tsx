import Link from "next/link";
import { WorkspaceGate } from "@/components/booking/workspace-gate";
import { currentActor } from "@/lib/booking/session";
import { roleHome, type Role } from "@/lib/booking/types";
import { switchView } from "@/app/booking-actions";
export default async function SwitchWorkspace({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; next?: string }>;
}) {
  const [actor, params] = await Promise.all([currentActor(), searchParams]);
  const role = params.view as Role;
  return (
    <WorkspaceGate>
      <h1>Switch workspace</h1>
      <p>You’re in the {actor.role} workspace.</p>
      {actor.demo && role !== 'receptionist' && Object.hasOwn(roleHome, role) && (
        <form action={switchView}>
          <input type="hidden" name="view" value={role} />
          <input type="hidden" name="next" value={params.next ?? "/"} />
          <button className="care-submit">Open {role} preview</button>
        </form>
      )}
      <Link className="care-textlink" href={roleHome[actor.role]}>
        Return to my workspace
      </Link>
    </WorkspaceGate>
  );
}
