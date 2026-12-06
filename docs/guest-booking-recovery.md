# MedBook P0: guest booking recovery

Guests can still make a booking without an account. From **Sign in → Find my guest booking**, they enter the email from the start of guest checkout and the reference shown when they booked. If both match, the email contains a single-use link valid for 30 minutes. **View booking** opens a 15-minute, read-only view of that exact reference, time, status and clinic. Phone-only bookings and bookings without a saved reference still need clinic help. The recovery link cannot turn into an account session, set a password, change contact details, cancel a booking or expose other appointments.
 
## Staging and release gates

- Apply the additive migration 027 on the intended isolated database using the migration owner. Keep the app’s roles restricted; only the service role can access the recovery table.
- On protected Vercel preview only, the recovery switch accepts the canonical deployment host and the existing Resend test sender and inbox. The preview cannot issue a link to a different address.
- For non-preview setups, check the canonical same-host HTTPS URL in `MEDBOOK_ACCOUNT_ORIGIN` and the approved identity email settings. Recovery requires `MEDBOOK_GUEST_RECOVERY=1`. Do not broaden email-provider permissions. Confirm link tracking is disabled on the identity sender. The link contains no appointment information and uses a fragment for the one-time code.
- Test first with a fictional guest booking and an approved test mailbox: recover after signing out, verify the exact reference and current status, close the view, and confirm that a used or expired link cannot reopen it. Confirm no email is sent for a mismatched contact and that account bookings cannot be recovered through this route. A local mail preview is not proof of provider delivery.
- If release needs to be stopped, set `MEDBOOK_GUEST_RECOVERY=0`; the new read and redeem endpoints will no longer authorize access. The app may be rolled back without removing the additive table. Keep public booking off until all applicable launch gates pass.
