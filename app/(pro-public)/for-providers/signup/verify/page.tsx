import { ProviderSignupPage } from "@/components/booking/provider-signup-page";
export const metadata = {
  title: "Verify your practice account | MedBook Pro",
  robots: { index: false, follow: false },
  referrer: "no-referrer" as const,
};
export default function Verify() {
  return <ProviderSignupPage verify />;
}
