import * as React from "react";
import { cn } from "@/lib/utils";

type Variant = "default" | "accent" | "success" | "warning" | "muted";

const styles: Record<Variant, string> = {
  default: "bg-input text-foreground border-border",
  accent: "bg-accent/10 text-accent border-accent/30",
  success: "bg-emerald-500/10 text-emerald-400 border-emerald-500/30",
  warning: "bg-amber-500/10 text-amber-400 border-amber-500/30",
  muted: "bg-card text-subtle border-border",
};

export function Badge({
  className,
  variant = "default",
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & { variant?: Variant }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium",
        styles[variant],
        className
      )}
      {...props}
    />
  );
}
