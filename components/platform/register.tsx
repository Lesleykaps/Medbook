import Link from "next/link";
import { requireOperator } from "@/lib/platform/auth";
import { protectedRead } from "@/lib/platform/page-read";
import { directory } from "@/lib/platform/registers";
import {
  AdminPage,
  Empty,
  GovHeading,
  State,
  WorkspaceFilter,
} from "./workspace";
export async function DirectoryRegister({
  kind,
  params,
}: {
  kind: "practices" | "providers";
  params: { workspace?: string; q?: string };
}) {
  const path = "/platform/" + kind,
    op = await requireOperator(path, "operations"),
    data = await protectedRead(
      path,
      directory(op, kind, params.workspace, params.q),
    );
  const clinic = kind === "practices",
    canReview = op.grants.some(
      (g) => g.role === "verification" && g.workspace === data.current.id,
    );
  return (
    <AdminPage operator={op} path={path}>
      <GovHeading
        title={clinic ? "Practices" : "Practitioners"}
        description={
          clinic
            ? "Branch listing status and upcoming visits within your assigned practice."
            : "Practitioners and their branch-specific listings. Each booking count covers future active visits."
        }
      />
      <WorkspaceFilter model={data}>
        <label>
          Search by name or location
          <input
            type="search"
            name="q"
            maxLength={100}
            defaultValue={data.term}
          />
        </label>
      </WorkspaceFilter>
      <section className="gov-panel">
        <h2>{clinic ? "Branch directory" : "Practitioner directory"}</h2>
        {data.rows.length ? (
          <ul className="gov-list">
            {data.rows.map((row) => (
              <li key={row.id} className="gov-row">
                <div>
                  <strong>{row.name}</strong>
                  <small>{row.place}</small>
                </div>
                <div>
                  <span>
                    {row.published ? "Public listing" : "Private listing"}
                  </span>
                  {row.status && <State value={row.status} />}
                </div>
                <div>
                  <strong>{row.upcoming} upcoming</strong>
                  {canReview && row.case_id && (
                    <Link
                      href={"/platform/verification/" + row.case_id}
                      className="gov-row-link"
                    >
                      Review credential
                    </Link>
                  )}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <Empty>No matching records in this practice.</Empty>
        )}
        {data.more && (
          <p>
            Showing the first 100 records. Refine the search to find another.
          </p>
        )}
      </section>
    </AdminPage>
  );
}
