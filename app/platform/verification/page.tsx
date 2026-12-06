import Link from "next/link";
import {
  AdminPage,
  Empty,
  GovDate,
  GovHeading,
  PageLinks,
  State,
} from "@/components/platform/workspace";
import { requireOperator } from "@/lib/platform/auth";
import { verificationQueue } from "@/lib/platform/verification";
import {
  caseStatuses,
  type CaseStatus,
} from "@/lib/platform/verification-types";
import { human } from "@/lib/platform/operations";
import { pageNumber } from "@/lib/billing/read";
export const metadata = { title: "Verification queue" };
export default async function Queue({
  searchParams,
}: {
  searchParams: Promise<{
    status?: string;
    kind?: string;
    q?: string;
    due?: string;
    page?: string;
  }>;
}) {
  const path = "/platform/verification",
    p = await searchParams,
    op = await requireOperator(path, "verification");
  const status = caseStatuses.includes(p.status as CaseStatus)
      ? (p.status as CaseStatus)
      : undefined,
    kind = p.kind === "provider" || p.kind === "facility" ? p.kind : undefined,
    due = p.due === "soon" ? "soon" : undefined;
  const cases = await verificationQueue(op, {
    status,
    kind,
    q: p.q?.trim().slice(0, 100),
    due,
    page: pageNumber(p.page),
  });
  return (
    <AdminPage operator={op} path={path}>
      <GovHeading
        title="Verification queue"
        description="Review professional registrations and facility licences submitted by your assigned practices."
      />
      <Link className="gov-row-link" href="/platform/pilot">Review pilot booking and data-handling sign-offs</Link>
      <form className="gov-filter">
        <label>
          Find a case
          <input
            name="q"
            type="search"
            defaultValue={p.q ?? ""}
            maxLength={100}
            placeholder="Name or practice"
          />
        </label>
        <label>
          Status
          <select name="status" defaultValue={status ?? ""}>
            <option value="">All submitted cases</option>
            {caseStatuses
              .filter((v) => v !== "draft")
              .map((v) => (
                <option key={v} value={v}>
                  {human(v)}
                </option>
              ))}
          </select>
        </label>
        <label>
          Credential
          <select name="kind" defaultValue={kind ?? ""}>
            <option value="">Both types</option>
            <option value="provider">Practitioner</option>
            <option value="facility">Facility</option>
          </select>
        </label>
        <label>
          Renewal
          <select name="due" defaultValue={due ?? ""}>
            <option value="">Any date</option>
            <option value="soon">Due within 30 days</option>
          </select>
        </label>
        <button className="gov-button">Apply filters</button>
      </form>
      <section className="gov-panel">
        <h2>Credential cases</h2>
        {cases.length ? (
          <ul className="gov-list">
            {cases.slice(0, 100).map((row) => (
              <li key={row.id} className="gov-row">
                <div>
                  <Link className="gov-row-link" href={path + "/" + row.id}>
                    {row.label}
                  </Link>
                  <small>
                    {row.kind === "facility" ? "Facility" : "Practitioner"} ·{" "}
                    {row.facility}
                  </small>
                </div>
                <div>
                  <State value={row.status} />
                  <small>{row.assigned_name ?? "Unassigned"}</small>
                </div>
                <div>
                  <small>Submitted</small>
                  <GovDate value={row.submitted_at} />
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <Empty>No submitted cases match these filters.</Empty>
        )}
      </section>
      <PageLinks
        base={path}
        page={pageNumber(p.page)}
        query={{
          status: status ?? "",
          kind: kind ?? "",
          due: due ?? "",
          q: p.q?.slice(0, 100) ?? "",
        }}
        more={cases.length > 100}
      />
    </AdminPage>
  );
}
