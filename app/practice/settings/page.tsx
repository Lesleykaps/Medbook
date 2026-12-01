import Link from "next/link";
import { Settings2 } from "lucide-react";
import { requirePractice } from "@/lib/booking/session";
import { branchesFor } from "@/lib/practice/access";
import { branchPolicy, offeringsFor } from "@/lib/practice/settings";
import { PracticeForm } from "@/components/booking/practice-form";
import { Reason, ServiceFields } from "@/components/booking/practice-fields";
import { money } from "@/lib/booking/types";
import { expansionLimits } from "@/lib/billing/entitlements";
import { db } from "@/lib/booking/clinic-database";
export const metadata = { title: "Practice settings | MedBook Pro" };
function BranchFields({
  name,
  city,
  move,
  cancel,
  requestHours = 24,
}: {
  name?: string;
  city?: string;
  move?: number | null;
  cancel?: number;
  requestHours?: number;
}) {
  return (
    <>
      <label>
        Branch name
        <input name="name" required maxLength={120} defaultValue={name} />
      </label>
      <label>
        City
        <input name="city" required maxLength={120} defaultValue={city} />
      </label>
      <label>
        Notice to reschedule (minutes)
        <input
          name="move"
          type="number"
          min="0"
          max="10080"
          defaultValue={move ?? ""}
        />
        <small>
          Leave blank for staff-managed changes. Zero allows patient changes
          until the visit starts.
        </small>
      </label>
      <label>
        Notice to cancel (minutes)
        <input
          name="cancel"
          type="number"
          min="0"
          max="10080"
          defaultValue={cancel ?? 0}
          required
        />
      </label>
      <label>
        Request review window (hours)
        <input
          name="requestHours"
          type="number"
          min="1"
          max="72"
          defaultValue={requestHours}
          required
        />
        <small>
          Applies to new requests at this branch. An unanswered request expires
          earlier if the visit starts first.
        </small>
      </label>
      <Reason />
    </>
  );
}
export default async function Settings({
  searchParams,
}: {
  searchParams: Promise<{ branch?: string }>;
}) {
  const q = await searchParams;
  const actor = await requirePractice("/practice/settings", true, q);
  const [branches, offerings, limits] = await Promise.all([
    branchesFor(actor),
    offeringsFor(actor),
    expansionLimits(db(), actor.workspace),
  ]);
  const branch =
    q.branch === undefined
      ? branches[0]
      : branches.find((b) => b.id === q.branch);
  const policy = branch ? await branchPolicy(actor.workspace, branch.id) : null;
  const people = [
    ...new Map(
      offerings.filter((o) => o.active).map((o) => [o.person, o.name]),
    ).entries(),
  ];
  return (
    <div className="practice-page">
      <header className="practice-heading">
        <div>
          <p className="practice-eyebrow">
            <Settings2 size={18} aria-hidden="true" />
            Practice management
          </p>
          <h1>Practice settings</h1>
        </div>
        <Link className="practice-control" href="/admin/reminders">
          Reminder timing
        </Link>
      </header>
      {branches.length > 0 && (
        <form className="practice-filters" action="/practice/settings">
          <label>
            Branch
            <select name="branch" defaultValue={branch?.id}>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </label>
          <button>Open settings</button>
        </form>
      )}
      {branch && policy ? (
        <>
          <section className="practice-panel">
            <h2>{branch.name}</h2>
            <p className="practice-muted">
              {branch.city} · Booking policies apply to future bookings.
            </p>
            <details>
              <summary>Edit branch and booking policies</summary>
              <PracticeForm
                op="branch"
                key={branch.id}
                values={{ id: branch.id, revision: branch.revision }}
                label="Save branch settings"
                dirty
              >
                <BranchFields
                  name={branch.name}
                  city={branch.city}
                  move={policy.move_notice_minutes}
                  cancel={policy.cancel_notice_minutes}
                  requestHours={policy.request_hours}
                />
              </PracticeForm>
            </details>
          </section>
          <section className="practice-panel">
            <h2>Services and fees</h2>
            <ul className="practice-list">
              {offerings
                .filter((o) => o.branch === branch.id)
                .map((o) => (
                  <li key={o.id}>
                    <div className="practice-row">
                      <div>
                        <strong>{o.service}</strong>
                        <small>
                          {o.name} · {o.minutes} min · {o.booking_mode === "request" ? "Practitioner review" : "Instant booking"}
                        </small>
                      </div>
                      <span>{money(o.fee)}</span>
                      <Link
                        href={"/admin/availability?doctor=" + o.id}
                        className="practice-control"
                      >
                        Manage hours
                      </Link>
                    </div>
                    <details>
                      <summary>
                        Edit {o.service} for {o.name}
                      </summary>
                      <PracticeForm
                        op="service"
                        values={{ id: o.id, revision: o.revision }}
                        label="Save service"
                        dirty
                      >
                        <ServiceFields o={o} />
                        <Reason />
                      </PracticeForm>
                    </details>
                  </li>
                ))}
            </ul>
            {limits.service && (
              <p className="practice-notice">{limits.service}</p>
            )}
            {people.length > 0 && !limits.service && (
              <details>
                <summary>Add branch service</summary>
                <PracticeForm
                  op="addService"
                  values={{ branch: branch.id }}
                  label="Add service"
                >
                  <label>
                    Practitioner
                    <select name="person" required>
                      {people.map(([id, name]) => (
                        <option key={id} value={id}>
                          {name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <ServiceFields />
                  <Reason />
                </PracticeForm>
              </details>
            )}
          </section>
        </>
      ) : (
        <p className="practice-empty">Choose a branch to open its settings.</p>
      )}
      <section className="practice-panel">
        {limits.branch ? (
          <>
            <h2>Branch capacity</h2>
            <p className="practice-notice">{limits.branch}</p>
          </>
        ) : (
          <details>
            <summary>Add a branch</summary>
            <PracticeForm op="branch" label="Create branch">
              <BranchFields />
            </PracticeForm>
          </details>
        )}
      </section>
    </div>
  );
}
