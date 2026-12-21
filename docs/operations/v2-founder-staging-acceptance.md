# MedBook V2 founder staging acceptance

Protected preview: https://medbook-v2-staging-git-codex-medbook-v2-lesley-kaps-projects.vercel.app

Sign in to Vercel on each device first. Use only the fictional role accounts in the ignored local `.medbook/v2-staging/test-accounts.json`; do not copy their passwords into this repository. Use `kapembezalesley@gmail.com` only for controlled guest/email tests. Record pass/fail and the date in `IMPLEMENTATION_STATUS.md`.

| Journey | Expected outcome |
| --- | --- |
| Guest discovery and booking | Only approved, published, entitled practitioner listings appear. The review shows price, time and in-person consulting venue. The saved request sends a private email link. |
| Guest recovery and cancellation | Reference plus matching email sends a single-use link. The link opens only its own appointment; reuse fails. A cancellable future request becomes cancelled with a history entry. |
| Patient | Register or sign in during checkout without losing the selected slot. Book, then view, reschedule or cancel the appointment from the patient workspace. |
| Practitioner | Sign in, review profile, services, availability, verification status, appointments and subscription. A published listing follows approval and entitlement; existing appointments remain accessible after entitlement expiry. |
| Administrator | Complete MFA. Review a fictional verification application, request correction, approve or reject as appropriate; review patients, practitioners, invoices and submitted payments within granted scopes. |
| Access control | Signed-out and wrong-role requests cannot open private workspaces or act on another account's appointment. Two simultaneous requests cannot reserve one slot. |
| Mobile | Repeat guest booking and each role's key navigation on a phone; forms and actions remain visible and usable by keyboard and touch. |

Open operations gates before pilot acceptance: a successful **scheduled** encrypted backup and independent restore; an approved response to delayed/missed GitHub schedules; real staging administrator MFA; complete deployed cross-role checks; actionable availability and application-error alerts. Spoken screen-reader review needs a human participant. The production backup, migration and rollback procedure is `docs/operations/v2-cutover.md`; no production step is authorized by this checklist.
