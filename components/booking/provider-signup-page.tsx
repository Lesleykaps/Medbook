import { ActionLink } from "@/components/ui/foundations";
import { sessionActor } from "@/lib/booking/session";
import { providerWorkspace } from "@/lib/onboarding/navigation";
import { SignupForm } from "./provider-signup";
import { MoreLink, signupOptions } from "./provider-acquisition";

export async function ProviderSignupPage({
  verify = false,
}: {
  verify?: boolean;
}) {
  const [actor, options] = await Promise.all([sessionActor(), signupOptions()]);
  const destination = actor && (await providerWorkspace(actor));
  return (
    <div className="pro-form-page">
      <MoreLink href="/for-providers">MedBook Pro overview</MoreLink>
      <p className="pro-kicker">Practice account</p>
      <h1>
        {actor
          ? "You’re signed in"
          : !options.available
            ? "Bring your practice to MedBook"
            : verify
              ? "Create your practice account"
              : "Set up your practice"}
      </h1>
      {actor && destination ? (
        <>
          <p>Continue in your current MedBook workspace.</p>
          <ActionLink href={destination}>Open workspace</ActionLink>
        </>
      ) : !options.available ? (
        <>
          <p>
            Online practice setup is not available yet. Existing practice teams can
            sign in to manage practitioners and appointments.
          </p>
          <ActionLink href="/access">Practice sign in</ActionLink>
        </>
      ) : (
        <>
          <p>
            {verify
              ? "Set a password to return to your private workspace. You can complete your profile and credentials at your own pace."
              : "Verify your email to start a private workspace for yourself or your clinic. Your directory listing has a separate credential review."}
          </p>
          <SignupForm
            verify={verify}
            preview={options.preview}
            trial={options.trial}
          />
        </>
      )}
    </div>
  );
}
