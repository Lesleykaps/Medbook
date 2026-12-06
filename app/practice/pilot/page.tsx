import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { cookieName, requirePractice } from "@/lib/booking/session";
import { BookingError } from "@/lib/booking/operations";
import { platformEnabled } from "@/lib/platform/identity";
import { practicePilot } from "@/lib/platform/pilot-approval";
import { Confirm, GovForm } from "@/components/platform/form";
import { GovHeading } from "@/components/platform/workspace";
import { PilotRecordSummary } from "@/components/platform/pilot-record";
import "@/app/platform/platform.css";

export const metadata = { title: "Pilot sign-off | MedBook Pro", robots: { index: false, follow: false } };

export default async function PracticePilot() {
  if (!platformEnabled()) notFound();
  await requirePractice("/practice/pilot", true);
  const data = await practicePilot((await cookies()).get(cookieName)?.value).catch(e => {
    if (e instanceof BookingError) notFound();
    throw e;
  });
  const open = data.history.some(r=>r.status==="submitted" || r.status==="approved");
  return (
    <div className="gov-surface">
      <GovHeading title="Pilot booking and data-handling sign-off" description="Submit one verified branch and service for MedBook review. This does not open public booking." />
      <section className="gov-panel">
        <h2>Record the signed agreement</h2>
        <p>Keep the agreement and supporting documents in your approved private storage. Enter references only, never patient information, passwords, or recovery keys.</p>
        {open ? <p>There is already a current sign-off. Ask your MedBook reviewer to close it before submitting a replacement.</p>
        : !data.offers.length ? <p>Publish a verified clinic and practitioner offering before submitting.</p>
        : <GovForm kind="pilot-submit" label="Submit for MedBook review">
          <label>Branch, practitioner and service
            <select name="scope" required defaultValue="">
              <option value="" disabled>Choose the pilot offering</option>
              {data.offers.map(o => {
                const value = JSON.stringify([o.clinic_id,o.doctor_id,o.visit_type_id]);
                return <option value={value} key={value}>{o.snapshot.clinic} · {o.snapshot.doctor} · {o.snapshot.service}</option>;
              })}
            </select>
          </label>
          <label>Signed agreement reference<input name="agreement" required minLength={3} maxLength={80} /></label>
          <label>Patient notice version<input name="notice" required minLength={3} maxLength={80} /></label>
          <label>Approved backup storage jurisdiction<input name="backupRegion" required minLength={2} maxLength={80} /></label>
          <label>Approved backup retention (days)<input type="number" name="backupDays" required min={1} max={365} /></label>
          <Confirm>I confirm the signed agreement covers the chosen service, availability, fees and booking rules, the patient notice and support contact, who may access data, patient-record retention, where encrypted backups are kept, and who handles incidents and restores.</Confirm>
        </GovForm>}
      </section>
      {data.history.map(record=><section className="gov-panel" key={record.id}><PilotRecordSummary record={record}/></section>)}
    </div>
  );
}
