import { UsersRound } from "lucide-react";
import { requirePractice } from "@/lib/booking/session";
import { branchesFor, practiceReasonLabels } from "@/lib/practice/access";
import { staffRoster, type StaffMember } from "@/lib/practice/staff";
import { PracticeForm } from "@/components/booking/practice-form";
import { Reason, BranchSelect } from "@/components/booking/practice-fields";
import { StaffInvitation } from "@/components/booking/staff-invitation";
import { visitTime } from "@/lib/booking/types";
import { invitationFeature } from "@/lib/billing/entitlements";
export const metadata = { title: "Staff and access | MedBook Pro" };
const roleLabels = {
  admin: "Practice manager",
  doctor: "Practitioner",
  receptionist: "Receptionist",
};
const auditLabels: Record<string, string> = {
  staff_change_declined: "Staff access change declined",
  staff_invited: "Invited a staff member",
  access_revoked: "Revoked staff access",
  branch_assigned: "Changed a branch assignment",
  invitation_reissued: "Reissued an invitation",
  ownership_accept: "Accepted ownership",
  ownership_propose: "Offered ownership",
  ownership_withdraw: "Withdrew ownership offer",
  diary_csv: "Exported a daily diary",
  diary_print: "Opened a print diary",
  branch_created: "Created a branch",
  branch_updated: "Updated a branch",
  service_added: "Added a service",
  service_updated: "Updated a service",
  exception_hours_updated: "Updated special hours",
};
export default async function Staff() {
  const actor = await requirePractice("/practice/staff", true);
  const [roster, branches] = await Promise.all([
    staffRoster(actor),
    branchesFor(actor),
  ]);
  const canManage = (m: StaffMember) =>
    m.id !== actor.account &&
    !m.owner &&
    m.status !== "Revoked" &&
    (roster.owner || m.role !== "admin");
  const successors = roster.members.filter(
    (m) =>
      m.role === "admin" && m.id !== actor.account && m.status === "Active",
  );
  return (
    <div className="practice-page">
      <header className="practice-heading">
        <div>
          <p className="practice-eyebrow">
            <UsersRound size={18} />
            Practice management
          </p>
          <h1>Staff and access</h1>
          <p>
            {branches.length} {branches.length === 1 ? "branch" : "branches"} ·{" "}
            {roster.members.filter((m) => m.status === "Active").length} active
            staff
          </p>
        </div>
        <a className="practice-control" href="#invite-staff">
          Invite staff
        </a>
      </header>
      <section className="practice-panel">
        <h2>Staff directory</h2>
        <ul className="practice-list">
          {roster.members.map((m) => {
            const feature = invitationFeature(m.role, m.status === "Invited");
            const reissueReason = feature && roster.limits[feature];
            return (
              <li key={m.id}>
                <div className="practice-row">
                  <div>
                    <strong>{m.name}</strong>
                    <small>
                      {m.owner ? "Practice owner" : roleLabels[m.role]} ·{" "}
                      {m.role === "admin"
                        ? "All practice branches"
                        : m.branches.join(", ") || "No assigned branch"}
                    </small>
                  </div>
                  <span className="practice-pill">{m.status}</span>
                </div>
                {canManage(m) && (
                  <details>
                    <summary>Manage {m.name}</summary>
                    <div className="practice-forms">
                      {m.role === "receptionist" && branches.length > 1 && (
                        <PracticeForm
                          op="assign"
                          values={{ id: m.id, previousBranch: m.branch ?? "" }}
                          label="Save assignment"
                        >
                          <BranchSelect
                            branches={branches}
                            current={m.branch ?? undefined}
                          />
                          <Reason />
                        </PracticeForm>
                      )}
                      {["Expired", "Invited"].includes(m.status) &&
                        (reissueReason ? (
                          <p className="practice-muted">{reissueReason}</p>
                        ) : (
                          <PracticeForm
                            op="reissue"
                            values={{ id: m.id }}
                            label="Reissue invitation"
                          >
                            <Reason />
                          </PracticeForm>
                        ))}
                      <PracticeForm
                        op="revoke"
                        values={{ id: m.id }}
                        label="Revoke access"
                        danger
                      >
                        <Reason />
                        <label>
                          <input type="checkbox" name="confirm" required /> End
                          this member’s sessions and disable their invitations.
                        </label>
                      </PracticeForm>
                    </div>
                  </details>
                )}
              </li>
            );
          })}
        </ul>
      </section>
      <section id="invite-staff" className="practice-panel">
        <h2>Invite staff</h2>
        <StaffInvitation
          branches={branches}
          owner={roster.owner}
          limits={roster.limits}
        />
      </section>
      {(roster.owner || roster.transfer?.nominee === actor.account) && (
        <section className="practice-panel">
          <h2>Practice ownership</h2>
          {roster.transfer?.nominee === actor.account ? (
            <PracticeForm
              op="accept"
              values={{ offerId: roster.transfer.offer_id }}
              label="Accept ownership"
            >
              <Reason />
              <label>
                <input name="confirm" type="checkbox" required /> I accept
                responsibility for this practice.
              </label>
            </PracticeForm>
          ) : roster.transfer ? (
            <PracticeForm
              op="withdraw"
              values={{ offerId: roster.transfer.offer_id }}
              label="Withdraw offer"
            >
              <p>Awaiting acceptance by {roster.transfer.name}.</p>
              <Reason />
              <label>
                <input type="checkbox" name="confirm" required /> Withdraw this
                offer.
              </label>
            </PracticeForm>
          ) : successors.length ? (
            <PracticeForm op="propose" label="Offer ownership">
              <label>
                New owner
                <select name="nominee" required>
                  {successors.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </label>
              <Reason />
              <label>
                <input type="checkbox" name="confirm" required /> Offer
                ownership to this manager. They must sign in and accept.
              </label>
            </PracticeForm>
          ) : (
            <p>
              Invite another manager and have them activate their account before
              transferring ownership.
            </p>
          )}
        </section>
      )}
      <section className="practice-panel">
        <h2>Recent access and diary activity</h2>
        {roster.events.length ? (
          <ul className="practice-list">
            {roster.events.map((e) => (
              <li className="practice-row" key={e.id}>
                <div>
                  <strong>{auditLabels[e.event] ?? e.event}</strong>
                  <small>
                    {e.name} ·{" "}
                    {practiceReasonLabels[
                      e.reason as keyof typeof practiceReasonLabels
                    ] ?? "Daily diary"}{" "}
                    · {e.outcome}
                  </small>
                </div>
                <time>{visitTime(e.recorded_at.toISOString())}</time>
              </li>
            ))}
          </ul>
        ) : (
          <p className="practice-empty">No practice activity recorded yet.</p>
        )}
      </section>
    </div>
  );
}
