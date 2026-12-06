import Link from "next/link";
import { useId, type ComponentProps, type ReactNode } from "react";

export type Tone = "neutral" | "info" | "success" | "warning" | "danger";
export function PendingIndicator() {
  return <span className="ui-pending-indicator" aria-hidden="true" />;
}

type Action = "primary" | "secondary" | "quiet" | "danger";

export function Button({
  variant = "primary",
  pending = false,
  type = "button",
  disabled,
  className = "",
  children,
  ...props
}: ComponentProps<"button"> & { variant?: Action; pending?: boolean }) {
  return (
    <button
      {...props}
      type={type}
      className={`ui-button ${className}`}
      data-variant={variant}
      disabled={disabled || pending}
      aria-busy={pending || undefined}
    >
      {pending && <PendingIndicator />}
      {children}
    </button>
  );
}

export function ActionLink({
  variant = "primary",
  className = "",
  ...props
}: ComponentProps<typeof Link> & { variant?: Action }) {
  return (
    <Link
      {...props}
      className={`ui-button ${className}`}
      data-variant={variant}
    />
  );
}

export function TextField({
  label,
  hint,
  error,
  id,
  ...input
}: Omit<ComponentProps<"input">, "children"> & {
  label: string;
  hint?: string;
  error?: string;
}) {
  const generated = useId();
  const fieldId = id ?? generated;
  const description = [
    input["aria-describedby"],
    hint && fieldId + "-hint",
    error && fieldId + "-error",
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <div className="ui-field">
      <label htmlFor={fieldId}>{label}</label>
      <input
        {...input}
        id={fieldId}
        aria-invalid={error ? true : input["aria-invalid"]}
        aria-describedby={description || undefined}
      />
      {hint && (
        <span id={fieldId + "-hint"} className="ui-hint">
          {hint}
        </span>
      )}
      {error && (
        <span id={fieldId + "-error"} className="ui-field-error">
          {error}
        </span>
      )}
    </div>
  );
}

export function StatusChip({
  tone,
  children,
}: {
  tone: Tone;
  children: ReactNode;
}) {
  return (
    <span className="ui-status" data-tone={tone}>
      {children}
    </span>
  );
}

export function Notice({
  tone = "info",
  title,
  children,
  announce = "status",
}: {
  tone?: Tone;
  title?: string;
  children: ReactNode;
  announce?: "status" | "alert" | "off";
}) {
  return (
    <div
      className="ui-notice"
      data-tone={tone}
      role={announce === "off" ? undefined : announce}
    >
      {title && <strong>{title}</strong>}
      <div>{children}</div>
    </div>
  );
}

export function SkipLink({ target = "main-content" }: { target?: string }) {
  return (
    <a className="ui-skip" href={"#" + target}>
      Skip to content
    </a>
  );
}

export function Switch({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <button
      type="button"
      className="ui-switch"
      role="switch"
      aria-label={label}
      aria-checked={checked}
      onClick={() => onChange(!checked)}
    >
      <span className="ui-switch-track" aria-hidden="true">
        <span />
      </span>
    </button>
  );
}
