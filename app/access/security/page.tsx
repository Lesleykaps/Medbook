import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { WorkspaceGate } from "@/components/booking/workspace-gate";
import { StaffSecurity } from "@/components/booking/staff-security";
import {
  cookieName,
  practiceDestination,
  receptionDestination,
} from "@/lib/booking/session";
import { readStaffMfa, staffMfaAvailable } from "@/lib/booking/staff-mfa";
import { roleHome } from "@/lib/booking/types";
export const metadata = {
  title: "Sign-in security | MedBook Pro",
  robots: { index: false },
};
export default async function StaffFactor({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const token = (await cookies()).get(cookieName)?.value ?? "";
  const s = await readStaffMfa(token);
  if (!s) redirect("/access?next=%2Faccess%2Fsecurity");
  const { next } = await searchParams;
  const destination =
    (next !== "/access/security" && practiceDestination(next ?? "")) ||
    receptionDestination(next ?? "") ||
    roleHome[s.role];
  return (
    <WorkspaceGate>
      <h1>Sign-in security</h1>
      {staffMfaAvailable() ? (
        <StaffSecurity
          enrolled={s.enrolled}
          verified={s.verified}
          owner={s.owner}
          policy={s.policy}
          fresh={s.fresh}
          next={destination}
        />
      ) : (
        <>
          <p>
            Contact your practice owner to configure the clinic’s authenticator
            service.
          </p>
          <Link className="portal-text" href={destination}>
            Return to my workspace
          </Link>
        </>
      )}
    </WorkspaceGate>
  );
}
