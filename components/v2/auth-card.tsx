import Link from "next/link";

const errors: Record<string, string> = {
  invalid: "Check the information and try again.", exists: "An account with this email already exists. Sign in or reset your password.",
  unverified: "Verify your email before signing in. You can request a new link below.",
  expired: "This link has expired or has already been used. Request a new one.",
  limited: "Too many attempts. Please try again in 15 minutes.",
};
export function AuthCard({ eyebrow, title, description, error, notice, children }: {
  eyebrow: string; title: string; description: string; error?: string; notice?: string; children: React.ReactNode;
}) {
  return <section className="v2-card"><span className="v2-eyebrow">{eyebrow}</span><h1>{title}</h1><p>{description}</p>
    {error && <p role="alert" className="v2-error">{errors[error] || errors.invalid}</p>}
    {notice && <p role="status" className="v2-note">{notice}</p>}
    {children}
    <div className="v2-foot"><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link><Link href="/contact">Help</Link></div>
  </section>;
}
