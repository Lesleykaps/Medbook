import Link from "next/link";

export default function NotFound() {
  return <main id="main-content" tabIndex={-1} className="v2-main"><section className="v2-card"><span className="v2-eyebrow">MedBook</span>
    <h1>Page not found</h1><p>This page may have moved or the link may have expired.</p>
    <p><Link href="/">Return to MedBook</Link></p></section></main>;
}
