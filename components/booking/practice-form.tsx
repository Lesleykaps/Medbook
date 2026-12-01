"use client";
import {
  useActionState,
  useState,
  startTransition,
  type ReactNode,
} from "react";
import { practiceChange } from "@/app/practice/actions";
import { Button } from "@/components/ui/foundations";
export function PracticeForm({
  op,
  values = {},
  label,
  children,
  dirty = false,
  danger = false,
}: {
  op: string;
  values?: Record<string, string | number>;
  label: string;
  children?: ReactNode;
  dirty?: boolean;
  danger?: boolean;
}) {
  const [state, action, pending] = useActionState(practiceChange, {});
  const [edited, setEdited] = useState(false);
  return (
    <form
      className="practice-form"
      action={action}
      onChange={() => setEdited(true)}
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        setEdited(false);
        startTransition(() => action(data));
      }}
    >
      <input type="hidden" name="op" value={op} />
      {Object.entries(values).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      {children}
      <Button
        type="submit"
        pending={pending}
        variant={danger ? "danger" : "primary"}
      >
        {label}
      </Button>
      {dirty && edited && <small>Unsaved changes</small>}
      {!edited && state.error && (
        <p role="alert" className="practice-notice" data-tone="danger">
          {state.error}
        </p>
      )}
      {!edited && state.message && (
        <p role="status" className="practice-notice">
          {state.message}
        </p>
      )}
      {!edited && state.code && (
        <label>
          Private invitation code for {state.recipient}
          <input
            readOnly
            value={state.code}
            onFocus={(e) => e.currentTarget.select()}
          />
          <small>
            Share privately with this member. They enter this code on the clinic
            invitation screen within seven days.
          </small>
        </label>
      )}
    </form>
  );
}
