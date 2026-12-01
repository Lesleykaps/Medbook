import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { PatientFrame } from "@/components/booking/patient-frame";
import { Button, Notice, StatusChip } from "@/components/ui/foundations";
import { requirePatientPage } from "@/lib/booking/session";
import { dataRequests } from "@/lib/booking/patient-account";
import { requestKinds, requestStates } from "@/lib/booking/patient-fields";
import { createPrivacyRequest } from "@/app/patient-actions";
import { retentionReasons, requestOutcomes } from "@/lib/booking/retention";
import { dayKey } from "@/lib/booking/types";
export const metadata = {
  title: "Privacy and data requests | MedBook",
  robots: { index: false },
};
export default async function Privacy({
  searchParams,
}: {
  searchParams: Promise<{ received?: string }>;
}) {
  const actor = await requirePatientPage("/account/privacy");
  const [requests, q] = await Promise.all([dataRequests(actor), searchParams]);
  return (
    <PatientFrame actor={actor} section="Account">
      <div className="portal-wrap">
        <Link className="portal-text" href="/account">
          <ArrowLeft size={16} aria-hidden="true" />
          Account settings
        </Link>
        <header className="portal-heading">
          <h1>Privacy and data requests</h1>
        </header>
        <div className="portal-columns">
          <section className="portal-panel">
            <h2>Send a request to your clinic</h2>
            <p>
              Your clinic reviews your request and any records it needs to
              retain. A deletion request starts a review.
            </p>
            <form action={createPrivacyRequest} className="portal-form">
              <label className="portal-field">
                Request type
                <select name="kind" defaultValue="" required>
                  <option value="" disabled>
                    Choose a request
                  </option>
                  {Object.entries(requestKinds).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <Button type="submit">Submit request</Button>
            </form>
            {q.received === "1" && (
              <Notice>
                Your request is on file. You can follow its status here.
              </Notice>
            )}
          </section>
          <aside className="portal-side">
            <section>
              <h2>Your requests</h2>
              {requests.length ? (
                <ul className="portal-request-list">
                  {requests.map((r) => (
                    <li key={r.id}>
                      <strong>{requestKinds[r.kind]}</strong>
                      <small>Submitted {dayKey(r.created_at)}</small>
                      <StatusChip tone="info">
                        {requestStates[r.state]}
                      </StatusChip>
                      {r.hold_reason && (
                        <p>
                          {retentionReasons[r.hold_reason]}. Your clinic will
                          review this hold on {r.review_on}.
                        </p>
                      )}
                      {(r.kind === "access" || r.kind === "export") && (
                        <a
                          className="portal-text"
                          href={"/account/privacy/" + r.id + "/export"}
                          download
                        >
                          Download my appointment diary
                        </a>
                      )}
                      {r.outcome && <p>{requestOutcomes[r.outcome]}</p>}
                    </li>
                  ))}
                </ul>
              ) : (
                <p>You have no data requests on file.</p>
              )}
            </section>
          </aside>
        </div>
      </div>
    </PatientFrame>
  );
}
