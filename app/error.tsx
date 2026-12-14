"use client";
import Link from "next/link";

export default function ErrorPage({reset}:{error:Error & {digest?:string};reset:()=>void}) {
  return <main id="main-content" tabIndex={-1} className="v2-main"><section className="v2-card"><span className="v2-eyebrow">MedBook</span>
    <h1>This page could not load</h1><p>Check your connection and try again. If you were making a booking, check your appointments before submitting again.</p>
    <button type="button" onClick={reset}>Try again</button><p><Link href="/v2/account">Go to your account</Link></p>
  </section></main>;
}
