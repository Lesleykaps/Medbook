# MedBook V2 founder staging acceptance

Protected preview: https://medbook-v2-staging-git-codex-medbook-v2-lesley-kaps-projects.vercel.app

Sign in to Vercel on each device first. Use the real, verified `kapembezalesley@gmail.com` account with your authenticator for administrator review. Use only fictional accounts from the ignored local `.medbook/v2-staging/test-accounts.json` for patient and practitioner roles; do not copy passwords into this repository or this guide. If that local file is unavailable, ask for a fresh private staging-only test-account handoff. Use your controlled inbox for guest/email tests. Record pass/fail and the date in `IMPLEMENTATION_STATUS.md`. Never make a real payment or create a real patient booking in staging.

## Ordered founder session

1. On desktop, open the protected staging URL, sign in to Vercel and confirm the homepage, public catalogue and MedBook Pro pricing show the independent-practitioner model, the 14-day first-publication trial and US$40/month. Open a fictional practitioner and check service price, date/time, consulting venue and mobile-friendly review text.
2. As a guest, make one **fictional** booking using an address you control. The email management link should open only that booking; reference alone should not. Request a recovery link, cancel a future booking and confirm status/history. Reusing a link should fail.
3. From another fictional booking review, choose Create a patient account. Verify the email, sign in and confirm the same practitioner, service and slot remain selected. Book, then view, reschedule and cancel from the patient workspace.
4. Sign in with the fictional practitioner account. Check onboarding progress, profile, services/prices, hours, consulting location, credential status, verification history, appointments and billing. A new credential should remain quarantined until scanning; an unapproved or expired practitioner must not appear publicly. Use only the prearranged fictional data for any submission.
5. Sign in with your real staging administrator account and complete MFA. Inspect verification, practitioner/patient and finance queues. Review a fictional application, request corrections and later approve only after opening clean evidence. Confirm the practitioner can publish only when approved and entitled. Inspect a fictional invoice, rejected/corrected submission and receipt. **Do not attest to or approve a real payment in staging.**
6. On a phone, repeat catalogue-to-review and each role's main navigation. Check visible focus with a keyboard on desktop, labels and error messages, and run the spoken screen-reader pass below. Record the exact device, browser, page and result.

The principal fictional deployed journeys above passed automated/operator staging checks on 24 December 2026. Your personal desktop/mobile and spoken acceptance has not been claimed. The production release remains blocked by dependable recovery/monitoring and production-only gates in `v2-cutover.md`.

| Journey | Expected outcome |
| --- | --- |
| Guest discovery and booking | Only approved, published, entitled practitioner listings appear. The review shows price, time and in-person consulting venue. The saved request sends a private email link. |
| Guest recovery and cancellation | Reference plus matching email sends a single-use link. The link opens only its own appointment; reuse fails. A cancellable future request becomes cancelled with a history entry. |
| Patient | Register or sign in during checkout without losing the selected slot. Book, then view, reschedule or cancel the appointment from the patient workspace. |
| Practitioner | Sign in, review profile, services, availability, verification status, appointments and subscription. A published listing follows approval and entitlement; existing appointments remain accessible after entitlement expiry. |
| Administrator | Complete MFA. Review a fictional verification application, request correction, approve or reject as appropriate; review patients, practitioners, invoices and submitted payments within granted scopes. |
| Access control | Signed-out and wrong-role requests cannot open private workspaces or act on another account's appointment. Two simultaneous requests cannot reserve one slot. |
| Mobile | Repeat guest booking and each role's key navigation on a phone; forms and actions remain visible and usable by keyboard and touch. |

Scheduled encrypted staging backup and independent database restore, the principal deployed fictional journeys and your real staging administrator MFA passed. Pilot sign-off still needs a dependable response to missed schedules, independent actionable availability/application-error alerts and your personal acceptance. The production backup, migration and rollback procedure is `docs/operations/v2-cutover.md`; this checklist authorizes no production step.

## Human screen-reader pass

On Windows, turn on Narrator with Windows+Ctrl+Enter; on iPhone use VoiceOver or on Android use TalkBack. On the staging homepage, use the screen reader's heading and landmark navigation to reach the marketplace, then open a practitioner and start a fictional booking. Confirm that the practitioner name, service, price, date, time, consulting location and validation errors are spoken in a sensible order. Repeat on sign-in, patient appointment detail, practitioner onboarding and the administrator verification/payment queues. On each form, confirm labels, required fields, error messages and action results are announced. Use Tab/Shift+Tab and Enter/Space without a mouse: focus must remain visible, menus must open and close, and focus must return predictably after dialogs. Record device, browser, assistive technology, page, pass/fail and the exact problem. A human spoken pass has not yet been completed or claimed.
