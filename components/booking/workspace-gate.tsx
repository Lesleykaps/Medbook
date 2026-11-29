import type { ReactNode } from "react";
import { MedbookBrand } from "./brand";

export function WorkspaceGate({ children }: { children: ReactNode }) {
  return (
    <div className="care-gate">
      <header className="care-wrap">
        <MedbookBrand />
      </header>
      <main className="care-wrap">
        <div>{children}</div>
      </main>
    </div>
  );
}
