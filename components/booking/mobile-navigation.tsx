"use client";
import { useEffect, useId, useRef } from "react";
import type { ReactNode } from "react";
import { Menu, X } from "lucide-react";

export function MobileNavigation({ children }: { children: ReactNode }) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const wide = window.matchMedia("(min-width: 768px)");
    const resize = () => {
      if (wide.matches) ref.current?.close();
    };
    wide.addEventListener("change", resize);
    return () => wide.removeEventListener("change", resize);
  }, []);
  return (
    <div className="mobile-navigation">
      <button
        ref={trigger}
        type="button"
        aria-label="Open navigation"
        aria-haspopup="dialog"
        aria-controls={id}
        onClick={() => ref.current?.showModal()}
      >
        <Menu />
      </button>
      <dialog
        onClose={() => trigger.current?.focus()}
        ref={ref}
        id={id}
        aria-label="Navigation"
        onKeyDown={(event) => {
          if (
            event.key !== "Tab" ||
            event.altKey ||
            event.metaKey ||
            event.ctrlKey
          )
            return;
          const controls = Array.from(
            event.currentTarget.querySelectorAll<HTMLElement>(
              "button:not([disabled]), a[href]",
            ),
          ).filter((control) => control.getClientRects().length > 0);
          if (!controls.length) return;
          const current = controls.indexOf(
            document.activeElement as HTMLElement,
          );
          const offset = event.shiftKey ? -1 : 1;
          event.preventDefault();
          controls[
            (current + offset + controls.length) % controls.length
          ].focus();
        }}
        onClick={(e) => {
          if (
            e.target === ref.current ||
            (e.target instanceof Element && e.target.closest("a"))
          )
            ref.current?.close();
        }}
      >
        <div className="menu-panel">
          <button
            type="button"
            aria-label="Close navigation"
            onClick={() => ref.current?.close()}
          >
            <X />
          </button>
          {children}
        </div>
      </dialog>
    </div>
  );
}
