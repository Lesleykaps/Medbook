import {
  AdminPage,
  Empty,
  GovHeading,
  GovDate,
  State,
  WorkspaceFilter,
} from "@/components/platform/workspace";
import { GovForm, Confirm } from "@/components/platform/form";
import { requireOperator } from "@/lib/platform/auth";
import { protectedRead } from "@/lib/platform/page-read";
import { contentDesk, faqQuestions } from "@/lib/platform/content";
export const metadata = { title: "Clinic information" };
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ workspace?: string }>;
}) {
  const path = "/platform/content",
    op = await requireOperator(path, "operations"),
    q = await searchParams,
    data = await protectedRead(path, contentDesk(op, q.workspace));
  return (
    <AdminPage operator={op} path={path}>
      <GovHeading
        title="Clinic information"
        description="Prepare practical answers for a clinic’s public profile. A second assigned operator reviews each revision before it appears on a published listing."
      />
      <WorkspaceFilter model={data} />
      <div className="gov-two">
        <section className="gov-panel">
          <h2>Answer revisions</h2>
          {data.rows.length ? (
            data.rows.map((row) => (
              <article key={row.id} className="gov-details">
                <div className="gov-row">
                  <div>
                    <strong>{faqQuestions[row.topic]}</strong>
                    <small>
                      {row.facility} · {row.name} ·{" "}
                      <GovDate value={row.submitted_at} />
                    </small>
                  </div>
                  <State value={row.state} />
                </div>
                <p>{row.answer}</p>
                {row.state === "submitted" && row.author !== op.id && (
                  <GovForm
                    kind="content"
                    fields={{ workspace: data.current.id, id: row.id }}
                    label="Record content decision"
                  >
                    <label>
                      Decision
                      <select name="action" required defaultValue="">
                        <option value="" disabled>
                          Choose a decision
                        </option>
                        <option value="publish">Publish answer</option>
                        <option value="decline">Return for revision</option>
                      </select>
                    </label>
                    <Confirm>
                      I reviewed the wording for public display.
                    </Confirm>
                  </GovForm>
                )}
              </article>
            ))
          ) : (
            <Empty>No submitted answers for this practice.</Empty>
          )}
        </section>
        <section className="gov-panel">
          <h2>Submit an answer</h2>
          <GovForm
            kind="content"
            fields={{ workspace: data.current.id, action: "submit" }}
            label="Submit answer for review"
          >
            <label>
              Clinic branch
              <select name="clinic" required>
                {data.branches.map((b) => (
                  <option value={b.id} key={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Question
              <select name="topic" required defaultValue="">
                <option value="" disabled>
                  Choose a question
                </option>
                {Object.entries(faqQuestions).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Public answer
              <textarea
                name="answer"
                required
                minLength={10}
                maxLength={500}
                rows={4}
              />
            </label>
          </GovForm>
        </section>
      </div>
    </AdminPage>
  );
}
