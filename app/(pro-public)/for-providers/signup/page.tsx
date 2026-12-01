import { ProviderSignupPage } from "@/components/booking/provider-signup-page";
export const metadata = {
  title: "Set up your practice | MedBook Pro",
  robots: { index: false, follow: false },
  referrer: "no-referrer" as const,
};
export default function Signup() {
  return <ProviderSignupPage />;
}
