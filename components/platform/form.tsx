"use client";
import { useActionState, type ReactNode } from "react";
import Link from "next/link";
import {
  governanceAction,
  reportIssue,
  submitCredential,
  submitPilotApproval,
  reviewPilotApproval,
  type Feedback,
} from "@/app/platform/actions";
export function GovForm({
  kind,
  fields = {},
  label,
  children,
  draft = false,
}: {
  kind: string;
  fields?: Record<string, string | number>;
  label: string;
  children?: ReactNode;
  draft?: boolean;
}) {
  const save =
    kind === "credential"
      ? submitCredential
      : kind === "report"
        ? reportIssue
        : kind === "pilot-submit"
          ? submitPilotApproval
          : kind === "pilot-review"
            ? reviewPilotApproval
            : governanceAction;
  const [state, action, pending] = useActionState<Feedback, FormData>(save, {});
  return (
    <form className="gov-form" action={action} aria-busy={pending || undefined}>
      <input type="hidden" name="kind" value={kind} />
      {Object.entries(fields).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      {children}
      <div className="gov-links">
        {draft && (
          <button
            type="submit"
            formNoValidate
            className="gov-button"
            name="intent"
            value="draft"
            disabled={pending}
          >
            Save draft
          </button>
        )}
        <button
          className="gov-primary"
          name={draft ? "intent" : undefined}
          value={draft ? "submit" : undefined}
          disabled={pending}
          type="submit"
        >
          {pending ? "Saving…" : label}
        </button>
      </div>
      {kind==="credential" && pending && <p role="status" className="gov-notice">Sending credential details and checking any attached registry extract…</p>}
      {state.error && (
        <p className="gov-error" role="alert">
          {state.error}
        </p>
      )}
      {state.message && (
        <div className="gov-notice" role="status">
          {state.message}
          {state.event && (
            <p className="gov-ref">Audit reference {state.event}</p>
          )}
          {state.href && <Link href={state.href}>View submission</Link>}
        </div>
      )}
    </form>
  );
}
export function Confirm({ children }: { children: ReactNode }) {
  return (
    <label className="gov-confirm">
      <input name="confirm" type="checkbox" required />
      {children}
    </label>
  );
}
