import { requireOperator } from "@/lib/platform/auth";
import { reviewerPilots } from "@/lib/platform/pilot-approval";
import { Confirm, GovForm } from "@/components/platform/form";
import { AdminPage, Empty, GovHeading } from "@/components/platform/workspace";
import { PilotRecordSummary } from "@/components/platform/pilot-record";

export const metadata = { title: "Pilot sign-offs | MedBook Admin" };

export default async function PilotReview() {
  const path="/platform/pilot";
  const op=await requireOperator(path,"verification");
  const records=await reviewerPilots(op);
  return (
    <AdminPage operator={op} path={path}>
      <GovHeading title="Pilot booking and data-handling reviews" description="Review signed records only for assigned practices. This is separate from switching public booking on." />
      {records.length === 0 && <Empty>No pilot sign-offs have been submitted for your assigned practices.</Empty>}
      {records.map(record => <section className="gov-panel" key={record.id}>
        <PilotRecordSummary record={record}/>
        {record.status==="submitted" && <>
          <GovForm kind="pilot-review" label="Approve sign-off" fields={{id:record.id,decision:"approved"}}>
            <Confirm>I verified the signed agreement, authorized owner, notice, access, retention, backup location and support arrangements for this exact offering.</Confirm>
          </GovForm>
          <GovForm kind="pilot-review" label="Decline sign-off" fields={{id:record.id,decision:"declined"}}>
            <Confirm>I confirm the practice must submit a replacement before public booking can be authorized.</Confirm>
          </GovForm>
        </>}
        {record.status==="approved" && <GovForm kind="pilot-review" label="Revoke sign-off" fields={{id:record.id,decision:"revoked"}}>
          <Confirm>I confirm this closes new public bookings for this offering. Existing appointments remain unchanged.</Confirm>
        </GovForm>}
      </section>)}
    </AdminPage>
  );
}
