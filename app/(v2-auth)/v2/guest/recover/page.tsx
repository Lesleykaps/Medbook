import { AuthCard } from "@/components/v2/auth-card";
export default async function GuestRecover({ searchParams }: { searchParams: Promise<{ sent?: string }> }) {
  const { sent } = await searchParams;
  return <AuthCard eyebrow="Guest access" title="Recover your booking" description="Enter your booking reference and the email used at checkout."
    notice={sent === "failed" ? "The email service is temporarily unavailable. Your existing booking is safe; try again shortly." : sent ? "If the details match a guest booking, a private access link has been sent." : undefined}>
    <form className="v2-form" action="/api/v2/booking/recover" method="post">
      <label>Booking reference<input name="reference" required autoComplete="off" /></label>
      <label>Email address<input name="email" type="email" required autoComplete="email" /></label>
      <button type="submit">Send access link</button>
    </form>
  </AuthCard>;
}
