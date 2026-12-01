import {
  AdminPage,
  Empty,
  GovHeading,
  GovDate,
  PageLinks,
  State,
  WorkspaceFilter,
} from "@/components/platform/workspace";
import { requireOperator } from "@/lib/platform/auth";
import { protectedRead } from "@/lib/platform/page-read";
import { appointmentOps } from "@/lib/platform/registers";
import { pageNumber } from "@/lib/billing/read";
export const metadata = { title: "Appointment operations" };
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ workspace?: string; view?: string; page?: string }>;
}) {
  const q = await searchParams,
    page = pageNumber(q.page),
    path = "/platform/appointments",
    op = await requireOperator(path, "operations"),
    delivery = q.view === "delivery";
  const data = await protectedRead(
    path,
    appointmentOps(op, q.workspace, delivery, (page - 1) * 25),
  );
  return (
    <AdminPage operator={op} path={path}>
      <GovHeading
        title="Appointment operations"
        description="Booking references, branch, time and delivery status for operational follow-up."
      />
      <WorkspaceFilter model={data}>
        <label>
          Show
          <select name="view" defaultValue={delivery ? "delivery" : "recent"}>
            <option value="recent">Created in the past 30 days</option>
            <option value="delivery">All delivery failures</option>
          </select>
        </label>
      </WorkspaceFilter>
      <section className="gov-panel">
        <h2>
          {delivery ? "Appointments with failed notices" : "Recent bookings"}
        </h2>
        {data.rows.length ? (
          <table className="gov-table">
            <thead>
              <tr>
                {[
                  "Booking reference",
                  "Branch",
                  "Visit time",
                  "Status",
                  "Failed notices",
                ].map((s) => (
                  <th scope="col" key={s}>
                    {s}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.rows.map((r) => (
                <tr key={r.reference}>
                  <td data-label="Booking reference">{r.reference}</td>
                  <td data-label="Branch">{r.clinic}</td>
                  <td data-label="Visit time">
                    <GovDate value={r.starts_at} />
                  </td>
                  <td data-label="Status">
                    <State value={r.status} />
                  </td>
                  <td data-label="Failed notices">{r.failures}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <Empty>No appointments match this view.</Empty>
        )}
      </section>
      <PageLinks
        base={path}
        query={{
          workspace: data.current.id,
          view: delivery ? "delivery" : "recent",
        }}
        page={page}
        more={data.more}
      />
    </AdminPage>
  );
}
