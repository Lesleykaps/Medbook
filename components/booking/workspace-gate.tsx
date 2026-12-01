import Link from "next/link";
import Image from "next/image";
import { ArrowLeft } from "lucide-react";
import type { ReactNode } from "react";
import { MedbookBrand } from "./brand";
import { SkipLink } from "@/components/ui/foundations";

export function WorkspaceGate({ children }: { children: ReactNode }) {
  return (
    <div className="access-shell">
      <SkipLink />
      <header className="site-mast">
        <div className="site-container mast-content">
          <MedbookBrand />
          <Link className="portal-text" href="/">
            <ArrowLeft size={16} aria-hidden="true" />
            Home
          </Link>
        </div>
      </header>
      <main id="main-content" tabIndex={-1} className="access-main">
        <div className="access-panel">{children}</div>
        <div className="portal-access-photo" aria-hidden="true">
          <Image
            src="/clinic-editorial.webp"
            alt=""
            fill
            sizes="(min-width: 800px) 42vw, 1px"
            unoptimized
          />
        </div>
      </main>
      <footer className="access-foot">MedBook Zimbabwe</footer>
    </div>
  );
}
