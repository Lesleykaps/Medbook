import * as React from "react";
import { cn } from "@/lib/utils";

export const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(({ className, ...props }, ref) => (
  <input
    ref={ref}
    className={cn(
      "h-11 w-full rounded-xl bg-input border border-border px-4 text-sm text-foreground placeholder:text-subtle/70 focus:outline-none focus:border-accent/60 focus:ring-2 focus:ring-accent/20 transition",
      className
    )}
    {...props}
  />
));
Input.displayName = "Input";
