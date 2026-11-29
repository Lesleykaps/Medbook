import { z } from "zod";

export const emailAddress = z.string().max(254).email();

/** @param {NodeJS.ProcessEnv} env */
export function resendPilotInbox(env) {
  const sender = env.MEDBOOK_EMAIL_FROM?.trim() ?? "";
  const inbox = env.MEDBOOK_TEST_INBOX?.trim();
  const testSender =
    /^(?:onboarding@resend\.dev|[^<>\r\n]+<onboarding@resend\.dev>)$/i;
  if (
    !env.RESEND_API_KEY?.trim() ||
    !testSender.test(sender) ||
    !emailAddress.safeParse(inbox).success
  )
    return null;
  return inbox;
}

/** @param {string} address @param {string} inbox */
export function matchesPilotInbox(address, inbox) {
  return address.trim().toLowerCase() === inbox.toLowerCase();
}
