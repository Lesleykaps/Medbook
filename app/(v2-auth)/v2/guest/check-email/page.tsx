import Link from "next/link";
import { AuthCard } from "@/components/v2/auth-card";
export default async function GuestCheckEmail({ searchParams }: { searchParams: Promise<{ reference?: string; status?: string; delivery?: string }> }) {
  const q = await searchParams;
  return <AuthCard eyebrow="Guest booking" title={q.delivery === "failed" ? "Booking saved; email delayed" : "Check your email"} description={q.delivery === "failed" ? "Your booking was saved, but we could not deliver its private access link. Keep your reference and request another link when email service is available." : "We sent a private, single-use management link to the address you provided."}>
    <p>Booking reference: <strong>{q.reference || "See your email"}</strong></p>
    <p>{q.status === "confirmed" ? "Your appointment is confirmed." : "Your request is pending practitioner approval."}</p>
    <p>The reference alone cannot open or change the appointment. <Link href="/v2/guest/recover">Request another access link</Link>.</p>
  </AuthCard>;
}
