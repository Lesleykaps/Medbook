# MedBook V2 founder staging acceptance

Protected preview: https://medbook-v2-staging-git-codex-medbook-v2-lesley-kaps-projects.vercel.app

Sign in to Vercel on each device first. Use the real, verified `kapembezalesley@gmail.com` account with your authenticator for administrator review. Use only fictional accounts from the ignored local `.medbook/v2-staging/test-accounts.json` for patient and practitioner roles; do not copy passwords into this repository. Use your controlled inbox for guest/email tests. Record pass/fail and the date in `IMPLEMENTATION_STATUS.md`. Never make a real payment or create a real patient booking in staging.

| Journey | Expected outcome |
| --- | --- |
| Guest discovery and booking | Only approved, published, entitled practitioner listings appear. The review shows price, time and in-person consulting venue. The saved request sends a private email link. |
| Guest recovery and cancellation | Reference plus matching email sends a single-use link. The link opens only its own appointment; reuse fails. A cancellable future request becomes cancelled with a history entry. |
| Patient | Register or sign in during checkout without losing the selected slot. Book, then view, reschedule or cancel the appointment from the patient workspace. |
| Practitioner | Sign in, review profile, services, availability, verification status, appointments and subscription. A published listing follows approval and entitlement; existing appointments remain accessible after entitlement expiry. |
| Administrator | Complete MFA. Review a fictional verification application, request correction, approve or reject as appropriate; review patients, practitioners, invoices and submitted payments within granted scopes. |
| Access control | Signed-out and wrong-role requests cannot open private workspaces or act on another account's appointment. Two simultaneous requests cannot reserve one slot. |
| Mobile | Repeat guest booking and each role's key navigation on a phone; forms and actions remain visible and usable by keyboard and touch. |

Scheduled encrypted backup and independent restore, and your real staging administrator MFA, passed. Pilot sign-off still needs a dependable response to missed schedules, full deployed cross-role journeys and independent actionable availability/application-error alerts. The production backup, migration and rollback procedure is `docs/operations/v2-cutover.md`; this checklist authorizes no production step.

## Human screen-reader pass

On Windows, turn on Narrator with Windows+Ctrl+Enter; on iPhone use VoiceOver or on Android use TalkBack. On the staging homepage, use the screen reader's heading and landmark navigation to reach the marketplace, then open a practitioner and start a fictional booking. Confirm that the practitioner name, service, price, date, time, consulting location and validation errors are spoken in a sensible order. Repeat on sign-in, patient appointment detail, practitioner onboarding and the administrator verification/payment queues. On each form, confirm labels, required fields, error messages and action results are announced. Use Tab/Shift+Tab and Enter/Space without a mouse: focus must remain visible, menus must open and close, and focus must return predictably after dialogs. Record device, browser, assistive technology, page, pass/fail and the exact problem. A human spoken pass has not yet been completed or claimed.
