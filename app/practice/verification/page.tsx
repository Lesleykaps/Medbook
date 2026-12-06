import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePractice } from "@/lib/booking/session";
import { managementAccess } from "@/lib/practice/access";
import { db } from "@/lib/booking/clinic-database";
import { practiceVerification } from "@/lib/platform/verification";
import { platformEnabled, human } from "@/lib/platform/operations";
import type { CredentialSubject } from "@/lib/platform/verification-types";
import { GovForm } from "@/components/platform/form";
import {
  GovHeading,
  State,
  Empty,
  GovDate,
} from "@/components/platform/workspace";
import "@/app/platform/platform.css";
export const metadata = { title: "Credential submissions | MedBook Pro" };
const subjectKey = (s: CredentialSubject) =>
  JSON.stringify([s.kind, s.clinic_id, s.doctor_id]);
export default async function PracticeVerification({
  searchParams,
}: {
  searchParams: Promise<{ case?: string }>;
}) {
  if (!platformEnabled()) notFound();
  const q = await searchParams,
    actor = await requirePractice("/practice/verification", false, q);
  if (
    actor.role !== "doctor" &&
    (actor.role !== "admin" || !(await managementAccess(actor, db())).owner)
  )
    notFound();
  const { subjects, cases, followups } = await practiceVerification(actor);
  const item = q.case ? cases.find((row) => row.id === q.case) : undefined;
  if (q.case && !item) notFound();
  const openSubjects = subjects.filter(
    (s) => !cases.some((row) => subjectKey(row) === subjectKey(s)),
  );
  const editable =
    !item ||
    [
      "draft",
      "needs_information",
      "rejected",
      "suspended",
      "expired",
      "approved",
    ].includes(item.status);
  return (
    <div className="gov-surface">
      <GovHeading
        title="Credential submissions"
        description="Submit a facility licence or practitioner registration for directory review. Each has its own decision and expiry date."
      />
      {actor.role === "admin" && <Link className="gov-row-link" href="/practice/pilot">Pilot booking and data-handling sign-off</Link>}
      {followups.length > 0 && (
        <section className="gov-panel">
          <h2>Appointments needing follow-up</h2>
          <p>
            Contact people with these existing visits to confirm arrangements or
            offer a different time.
          </p>
          <ul className="gov-list">
            {followups.map((f) => (
              <li key={f.reference} className="gov-row">
                <div>
                  <Link
                    className="gov-row-link"
                    href={
                      (actor.role === "doctor"
                        ? "/doctor/schedule"
                        : "/admin/appointments") +
                      "?ref=" +
                      encodeURIComponent(f.reference)
                    }
                  >
                    {f.reference}
                  </Link>
                  <small>
                    {f.clinic} · {f.doctor}
                  </small>
                </div>
                <GovDate value={f.starts_at} />
              </li>
            ))}
          </ul>
        </section>
      )}
      <div className="gov-two">
        <section className="gov-panel">
          <h2>{item ? item.label : "New submission"}</h2>
          {item && (
            <>
              <State value={item.status} />
              <p className="gov-muted">
                Last updated <GovDate value={item.updated_at} />
              </p>
              {item.has_draft && (
                <p className="gov-notice">
                  You have a saved amendment. Submit it when it is ready for
                  review.
                </p>
              )}
              {item.expires_at && (
                <p>
                  Valid through{" "}
                  {new Intl.DateTimeFormat("en-GB", {
                    timeZone: "Africa/Harare",
                    dateStyle: "medium",
                  }).format(new Date(item.expires_at.valueOf() - 1))}
                  .
                </p>
              )}
              {item.public_reason && (
                <p className="gov-notice">{human(item.public_reason)}</p>
              )}
            </>
          )}
          {editable && (item || openSubjects.length) ? (
            <GovForm
              key={(item?.id ?? "new") + "-" + (item?.version ?? 0)}
              kind="credential"
              fields={item ? { caseId: item.id, version: item.version } : {}}
              draft
              label="Submit for review"
            >
              {item ? (
                <input type="hidden" name="subject" value={subjectKey(item)} />
              ) : (
                <label>
                  Credential subject
                  <select name="subject" required defaultValue="">
                    <option value="" disabled>
                      Choose a facility or practitioner
                    </option>
                    {openSubjects.map((s) => (
                      <option key={subjectKey(s)} value={subjectKey(s)}>
                        {s.kind === "facility" ? "Facility" : "Practitioner"} ·{" "}
                        {s.label}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <div className="gov-fields">
                <label>
                  Regulator
                  <input
                    name="regulator"
                    defaultValue={item?.regulator ?? ""}
                    maxLength={120}
                    required
                  />
                </label>
                <label>
                  Registration number
                  <input
                    name="registration"
                    defaultValue={item?.registration ?? ""}
                    maxLength={64}
                    required
                  />
                </label>
              </div>
              <label>
                Scope of practice or facility services
                <textarea
                  name="scope"
                  defaultValue={item?.scope ?? ""}
                  rows={3}
                  maxLength={240}
                  required
                />
                <small className="gov-muted">
                  When approved, the practitioner profile may show this
                  professional scope and the registry check date.
                </small>
              </label>
              <label>
                Evidence file
                <input type="file" name="evidence" accept=".txt,text/plain" />
                <small className="gov-muted">
                  Plain-text registry extract, up to 32 KB. Include professional
                  registration details only.
                </small>
              </label>
              {item?.status === "approved" && (
                <p className="gov-notice">
                  Submitting a renewal sends this credential back for review and
                  can pause its public listing.
                </p>
              )}
            </GovForm>
          ) : (
            <Empty>
              {item
                ? "The verification team has this submission."
                  : "Your submissions are saved. Open an item under Your submissions to see its status."}
            </Empty>
          )}
          {item && (
            <Link className="gov-row-link" href="/practice/verification">
              All submissions
            </Link>
          )}
        </section>
        <aside className="gov-panel">
          <h2>Your submissions</h2>
          {cases.length ? (
            <ul className="gov-list">
              {cases.map((row) => (
                <li className="gov-row" key={row.id}>
                  <div>
                    <Link
                      className="gov-row-link"
                      href={"/practice/verification?case=" + row.id}
                    >
                      {row.label}
                    </Link>
                    {row.renewal_due && <small>Renewal due within 30 days</small>}
                    <small>
                      {row.kind === "provider" ? "Practitioner" : "Facility"} ·{" "}
                      {row.facility}
                    </small>
                  </div>
                  <State value={row.status} />
                </li>
              ))}
            </ul>
          ) : (
            <Empty>Your first submission will appear here.</Empty>
          )}
        </aside>
      </div>
    </div>
  );
}
