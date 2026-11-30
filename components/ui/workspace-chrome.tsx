"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Building2, Menu, X } from "lucide-react";
import { MedbookBrand } from "@/components/booking/brand";
import { SkipLink } from "./foundations";

type ChromeProps = {
  product: "MedBook Pro" | "MedBook Admin";
  home: string;
  context: string;
  roleLabel: string;
  nav: ReactNode;
  account?: ReactNode;
  children: ReactNode;
};

export function WorkspaceChrome({
  product,
  home,
  context,
  roleLabel,
  nav,
  account,
  children,
}: ChromeProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const drawerId = useId();
  const name = product + " navigation";
  useEffect(() => {
    if (!open) return;
    const desktop = window.matchMedia("(min-width: 1024px)");
    const closeOnDesktop = () => {
      if (desktop.matches) dialog.current?.close();
    };
    closeOnDesktop();
    desktop.addEventListener("change", closeOnDesktop);
    return () => desktop.removeEventListener("change", closeOnDesktop);
  }, [open]);

  return (
    <div className="work-shell staff-shell">
      <SkipLink target="staff-main" />
      <aside className="work-rail" aria-label={product}>
        <MedbookBrand href={home} product={product} />
        <nav aria-label={name}>{nav}</nav>
      </aside>
      <div className="work-column">
        <header className="work-top">
          <button
            type="button"
            className="work-menu-toggle"
            aria-label="Open navigation"
            aria-expanded={open}
            aria-controls={drawerId}
            onClick={() => {
              dialog.current?.showModal();
              setOpen(true);
            }}
          >
            <Menu size={20} aria-hidden="true" />
          </button>
          <div className="work-context">
            <span className="context-icon">
              <Building2 size={18} aria-hidden="true" />
            </span>
            <span>
              <strong>{context}</strong>
              <small>{roleLabel}</small>
            </span>
          </div>
          {account && <div className="work-account">{account}</div>}
        </header>
        <main id="staff-main" tabIndex={-1} className="work-main">
          {children}
        </main>
        <footer className="work-foot">
          <span>{product}</span>
          <span>Harare time (CAT)</span>
        </footer>
      </div>
      <dialog
        ref={dialog}
        id={drawerId}
        aria-label={name}
        className="work-drawer"
        onClose={() => setOpen(false)}
        onClick={(event) => {
          if (
            event.target === dialog.current ||
            (event.target instanceof Element && event.target.closest("a[href]"))
          )
            dialog.current?.close();
        }}
      >
        <div className="drawer-body">
          <div className="drawer-head">
            <MedbookBrand product={product} href={home} />
            <button
              type="button"
              className="work-menu-toggle"
              aria-label="Close navigation"
              autoFocus
              onClick={() => dialog.current?.close()}
            >
              <X size={20} aria-hidden="true" />
            </button>
          </div>
          <nav aria-label={name}>{nav}</nav>
        </div>
      </dialog>
    </div>
  );
}
