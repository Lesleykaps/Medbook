import Link from "next/link";
export function AdminNav() {
  return <nav className="v2-admin-nav" aria-label="Platform administration">
    <Link href="/v2/admin">Overview</Link><Link href="/v2/admin/verification">Verification</Link>
    <Link href="/v2/admin/practitioners">Practitioners</Link><Link href="/v2/admin/patients">Patients</Link>
    <Link href="/v2/admin/appointments">Appointments</Link><Link href="/v2/admin/billing">Billing</Link>
    <Link href="/v2/admin/marketplace">Marketplace</Link><Link href="/v2/admin/support">Support</Link>
    <Link href="/v2/admin/audit">Audit</Link>
  </nav>;
}
