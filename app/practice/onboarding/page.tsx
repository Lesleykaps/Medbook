import Link from "next/link";
import { Check, Circle, ArrowRight, LockKeyhole } from "lucide-react";
import { StatusChip } from "@/components/ui/foundations";
import { SetupForm } from "@/components/booking/provider-setup-form";
import { setupContext } from "./context";
import { human } from "@/lib/platform/operations";
import "./setup.css";

export const metadata = { title: "Practice setup | MedBook Pro" };
function Step({
  title,
  done,
  children,
}: {
  title: string;
  done?: boolean;
  children: React.ReactNode;
}) {
  const Icon = done ? Check : Circle;
  return (
    <li className="setup-step">
      <span className="setup-icon" data-done={Boolean(done)}>
        <Icon size={18} aria-hidden="true" />
        <span className="setup-sr">{done ? "Complete" : "To do"}</span>
      </span>
      <div>
        <h2>{title}</h2>
        {children}
      </div>
    </li>
  );
}
export default async function PracticeSetup() {
  const {
    actor,
    setup: s,
    verification,
  } = await setupContext("/practice/onboarding");
  const reviewed = s.cases.filter((c) => c.status === "approved").length === 2;
  const status = s.published
    ? "Published"
    : reviewed ||
        s.cases.some((c) =>
          ["needs_information", "rejected", "expired", "suspended"].includes(
            c.status,
          ),
        )
      ? "Action needed"
      : s.cases.some((c) => ["submitted", "under_review"].includes(c.status))
        ? "In review"
        : "Private";
  const diary =
    "/practice/calendar?" +
    new URLSearchParams({
      branch: s.clinic_id ?? "",
      doctor: s.doctor_id ?? "",
      view: "week",
    }).toString();
  return (
    <div className="setup-surface">
      <header className="setup-head">
        <div>
          <p className="setup-label">MedBook Pro · Getting started</p>
          <h1>Practice setup</h1>
          <p>
            {s.name
              ? s.name + " · " + s.city
              : "Create your first branch and prepare your directory listing."}
          </p>
        </div>
        <StatusChip
          tone={
            s.published
              ? "success"
              : status === "Action needed"
                ? "warning"
                : "neutral"
          }
        >
          {status}
        </StatusChip>
      </header>
      <div className="setup-grid">
        <ol className="setup-list">
          <Step title="Verify your work email" done>
            <p>
              Your contact address was confirmed when you created this account.
            </p>
          </Step>
          <Step title="Add your practice" done={Boolean(s.kind)}>
            {s.kind ? (
              <>
                <p>
                  {s.kind === "individual"
                    ? "Individual practice"
                    : "Clinic team"}{" "}
                  · {s.name}, {s.city}
                </p>
                <Link
                  href={
                    "/practice/settings?branch=" +
                    encodeURIComponent(s.clinic_id!)
                  }
                >
                  Edit branch settings
                </Link>
              </>
            ) : (
              <SetupForm part="practice" />
            )}
          </Step>
          <Step
            title="Add a practitioner and service"
            done={Boolean(s.profile)}
          >
            {!s.kind ? (
              <p>Save your practice details to start a profile.</p>
            ) : s.profile ? (
              <>
                <p>
                  {s.profile.doctor} · {s.profile.visit}
                </p>
                <Link href="/practice/onboarding/preview">
                  Preview and edit profile
                </Link>
              </>
            ) : s.kind === "clinic" && !s.team.length ? (
              <>
                <p>
                  Invite the first practitioner to this branch, then return here
                  to choose them.
                </p>
                <Link href="/practice/staff">Invite a practitioner</Link>
              </>
            ) : (
              <SetupForm
                part="service"
                owner={actor.name}
                kind={s.kind}
                team={s.team}
              />
            )}
          </Step>
          <Step title="Submit credentials for review" done={reviewed}>
            <p>
              The facility licence and the practitioner’s registration are
              reviewed separately.
            </p>
            {s.cases.length > 0 && (
              <ul className="setup-cases">
                {s.cases.map((c) => (
                  <li key={c.id}>
                    <strong>
                      {c.kind === "facility" ? "Facility" : "Practitioner"}
                    </strong>{" "}
                    · {human(c.status)}
                    {c.public_reason && <small>{human(c.public_reason)}</small>}
                    {verification && (
                      <Link href={"/practice/verification?case=" + c.id}>
                        Open submission
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {verification && s.clinic_id ? (
              <Link href="/practice/verification">
                {reviewed
                  ? "View credential decisions"
                  : "Manage credential submissions"}
              </Link>
            ) : (
              <p>
                {verification
                  ? "Add the practice first."
                  : "Credential submissions are currently paused."}
              </p>
            )}
            {s.cases.some((c) =>
              [
                "needs_information",
                "rejected",
                "suspended",
                "expired",
              ].includes(c.status),
            ) && (
              <p>
                Open the submission to read the reason, update the registration
                or evidence and submit it for review.
              </p>
            )}
          </Step>
          <Step title="Set bookable hours" done={s.hours.length > 0}>
            {s.doctor_id ? (
              <>
                <p>
                  {s.hours.length
                    ? `${s.hours.length} weekly opening period${s.hours.length === 1 ? "" : "s"} saved.`
                    : "Choose the days and times patients can book. All hours use Harare time."}
                </p>
                <Link
                  href={
                    "/admin/availability?doctor=" +
                    encodeURIComponent(s.doctor_id)
                  }
                >
                  Manage weekly hours
                </Link>
              </>
            ) : (
              <p>
                Hours become available once you have a practitioner and service.
              </p>
            )}
          </Step>
          {s.kind === "clinic" && (
            <Step title="Invite your team" done={s.team.length > 0}>
              <p>
                {s.team.length
                  ? `${s.team.length} named practitioner${s.team.length === 1 ? "" : "s"} with an account or current invitation.`
                  : "Manage staff invitations for this branch."}{" "}
                Reception access depends on your plan.
              </p>
              <Link href="/practice/staff">Manage staff and invitations</Link>
            </Step>
          )}
        </ol>
        <aside className="setup-side">
          <LockKeyhole size={21} aria-hidden="true" />
          <h2>Your directory listing</h2>
          <p>
            {s.published
              ? "Patients can find your approved profile. Your diary controls which times are available."
              : reviewed
                ? "Your saved listing is no longer covered by the published details. Open your credential submissions to request a review of the current details."
                : "The verification team must approve your facility and practitioner credentials before patients can find this profile or book."}
          </p>
          {s.profile && (
            <Link href="/practice/onboarding/preview">
              Open profile preview <ArrowRight size={14} aria-hidden="true" />
            </Link>
          )}
          {s.doctor_id && (
            <Link href={diary}>
              Open practice diary <ArrowRight size={14} aria-hidden="true" />
            </Link>
          )}
          {s.cases.some((c) => c.status === "submitted") &&
            !s.reviewerAssigned && (
              <p>
                Submission received. A verification officer has yet to be
                assigned.
              </p>
            )}
          <Link href="/practice/billing">View subscription</Link>
        </aside>
      </div>
    </div>
  );
}
