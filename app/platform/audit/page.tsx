import {
  AdminPage,
  Empty,
  GovHeading,
  GovDate,
  State,
  WorkspaceFilter,
  PageLinks,
} from "@/components/platform/workspace";
import { requireOperator } from "@/lib/platform/auth";
import { protectedRead } from "@/lib/platform/page-read";
import { auditRows } from "@/lib/platform/registers";
import { human } from "@/lib/platform/operations";
import { pageNumber } from "@/lib/billing/read";
export const metadata = { title: "Audit log" };
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{
    workspace?: string;
    outcome?: string;
    q?: string;
    page?: string;
  }>;
}) {
  const path = "/platform/audit",
    op = await requireOperator(path, "audit"),
    q = await searchParams,
    page = pageNumber(q.page),
    data = await protectedRead(
      path,
      auditRows(op, q.workspace, q.outcome ?? "", q.q ?? "", page),
    );
  return (
    <AdminPage operator={op} path={path}>
      <GovHeading
        title="Audit log"
        description="Recorded actions in your assigned practice and events for your own operator account."
      />
      <WorkspaceFilter model={data}>
        <label>
          Action or audit reference
          <input
            name="q"
            type="search"
            defaultValue={data.term}
            maxLength={90}
          />
        </label>
        <label>
          Outcome
          <select name="outcome" defaultValue={data.filter}>
            <option value="all">All outcomes</option>
            <option value="allowed">Allowed</option>
            <option value="denied">Denied</option>
          </select>
        </label>
      </WorkspaceFilter>
      <section className="gov-panel">
        <h2>Event timeline</h2>
        {data.rows.length ? (
          <ol className="gov-list">
            {data.rows.map((e) => (
              <li className="gov-row" key={e.id}>
                <div>
                  <strong>{human(e.action)}</strong>
                  <small>
                    {e.actor} · <GovDate value={e.occurred_at} />
                  </small>
                  {e.reason && <span>{human(e.reason)}</span>}
                  <small className="gov-ref">Audit reference {e.id}</small>
                </div>
                <State value={e.outcome} />
              </li>
            ))}
          </ol>
        ) : (
          <Empty>No recorded events match these filters.</Empty>
        )}
      </section>
      <PageLinks
        base={path}
        query={{
          workspace: data.current.id,
          outcome: data.filter,
          q: data.term,
        }}
        page={page}
        more={data.more}
      />
      <form className="gov-form" action="/platform/audit/export" method="post">
        <input type="hidden" name="workspace" value={data.current.id} />
        <input type="hidden" name="outcome" value={data.filter} />
        <input type="hidden" name="q" value={data.term} />
        <button className="gov-button">Export filtered events (CSV)</button>
        <small className="gov-muted">
          Up to 500 newest matching events. The export is recorded in the audit
          log.
        </small>
      </form>
    </AdminPage>
  );
}
