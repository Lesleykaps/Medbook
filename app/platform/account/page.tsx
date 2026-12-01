import { AdminPage, GovHeading } from "@/components/platform/workspace";
import { Notice } from "@/components/ui/foundations";
import { requireOperator } from "@/lib/platform/auth";
import { ownSessions } from "@/lib/platform/identity";
import { billTime } from "@/lib/billing/types";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "My account",
  robots: { index: false, follow: false },
};
export default async function OperatorAccount({
  searchParams,
}: {
  searchParams: Promise<{ done?: string; error?: string }>;
}) {
  const operator = await requireOperator("/platform/account");
  const [sessions, params] = await Promise.all([
    ownSessions(operator),
    searchParams,
  ]);
  return (
    <AdminPage operator={operator} path="/platform/account">
      <GovHeading
        title="My account"
        description={operator.name + " · " + operator.email}
      />
      {params.done === "1" && (
        <Notice tone="success">
          Your other operator sessions have been signed out.
        </Notice>
      )}
      <section className="gov-panel">
        <h2>Active sessions</h2>
        <p>
          Times are shown in Harare time. Inactive sessions expire after 30
          minutes.
        </p>
        <ul>
          {sessions.map((session) => (
            <li key={session.id}>
              <strong>
                {session.id === operator.sessionId
                  ? "This session"
                  : "Other session"}
              </strong>
              <p>
                Signed in {billTime(session.created)} · Last active{" "}
                {billTime(session.last_active)}
              </p>
            </li>
          ))}
        </ul>
        {sessions.length > 1 && (
          <form
            className="gov-fields"
            method="post"
            action="/platform/access/session"
          >
            <input type="hidden" name="mode" value="revoke-others" />
            <label className="gov-confirm">
              <input type="checkbox" name="confirm" value="yes" required /> End
              all other operator sessions
            </label>
            {params.error === "confirm" && (
              <Notice tone="danger" announce="alert">
                Confirm which sessions to end before continuing.
              </Notice>
            )}
            <button type="submit" className="gov-button">
              Sign out other sessions
            </button>
          </form>
        )}
      </section>
    </AdminPage>
  );
}
