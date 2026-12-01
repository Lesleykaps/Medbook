"use client";
import {
  startTransition,
  useActionState,
  useState,
  type ReactNode,
} from "react";
import { Button } from "@/components/ui/foundations";
import { billingChange } from "@/app/practice/billing/actions";
export function BillingForm({
  op,
  values = {},
  label,
  children,
  secondary = false,
}: {
  op: string;
  values?: Record<string, string | number>;
  label: string;
  children?: ReactNode;
  secondary?: boolean;
}) {
  const [state, action, pending] = useActionState(billingChange, {});
  const [edited, setEdited] = useState(false);
  return (
    <form
      className="practice-form billing-form"
      action={action}
      onChange={() => setEdited(true)}
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        setEdited(false);
        startTransition(() => action(data));
      }}
    >
      <input type="hidden" name="op" value={op} />
      {Object.entries(values).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      {children}
      <Button
        type="submit"
        variant={secondary ? "secondary" : "primary"}
        pending={pending}
      >
        {label}
      </Button>
      {!edited && state.error && (
        <p className="practice-notice" data-tone="error" role="alert">
          {state.error}
        </p>
      )}
      {!edited && state.message && (
        <p className="practice-notice" role="status">
          {state.message}
        </p>
      )}
    </form>
  );
}
export function PrintBillingDocument({ label }: { label: string }) {
  return (
    <button
      type="button"
      className="practice-control billing-print"
      onClick={() => window.print()}
    >
      {label}
    </button>
  );
}
