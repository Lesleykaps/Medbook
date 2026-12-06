# MedBook: first clinic pilot sign-off

**Status: draft for discussion.** This does not authorize contact with a clinic, live patient booking, a database export, or release of draft PR #2.

## What the clinic and MedBook agree

- [ ] Clinic and branch: ____________________; clinic lead and backup contact: ____________________.
- [ ] One verified practitioner and service: ____________________; appointment length, hours, fee/currency, and pay-at-clinic rules: ____________________.
- [ ] Confirm whether staff approve booking requests or appointments are confirmed immediately. Name the receptionist responsible for requests, cancellations, and failed notices: ____________________.
- [ ] Approve the patient notice, clinic contact and fallback, who can access information, and a verified sign-in requirement for the pilot if guest recovery is not ready.
- [ ] Confirm the permitted backup storage jurisdiction and the 14-day encrypted daily backup policy. Name the person responsible for key recovery and the alternate: ____________________. Backup retention is separate from the clinic's patient-record retention.
- [ ] Agree acceptable data loss and time to recover, and confirm what happens if a backup fails or runs late. Pilot candidates to discuss: no more than 24 hours of data loss and recovery within eight hours.
- [ ] Clinic lead decision/date: ____________________. MedBook technical owner decision/date: ____________________.

## What MedBook verifies before switching public booking on

- [ ] Review the draft PR and its required checks, rehearsal evidence, migration and rollback plan. Do not merge or deploy until authorized separately.
- [ ] Sign in, book with fictional data, look up and cancel at reception, and check small-screen and keyboard operation. Verify the clinic and other clinics cannot see each other's records.
- [ ] Confirm the real email delivery path and failure handling, or explicitly approve a staffed manual fallback before relying on messages. The current manual staging check is not a production alert.
- [ ] Approve the production backup job separately. Verify the first live backup, an approved isolated restore, recovery keys, private files, and a delivered backup alert.
- [ ] Select one clinic, one branch and one service for the rollout. Keep live wallet payment and outbound WhatsApp off. Keep public booking off until the authorized go/no-go.

See the [production release runbook](production-release-runbook.md) for the technical sequence.

## Record the sign-off in MedBook

1. Rehearse with fictional data on a separate database. Apply migration 028 before deploying the release candidate. No migration or release is authorized by this document.
2. The designated clinic owner signs in and opens **Credential submissions → Pilot booking and data-handling sign-off**. Select one verified branch, practitioner and service. Record the signed agreement reference, patient notice version, approved backup jurisdiction and retention, then confirm the agreement. Keep supporting documents in approved private storage. Never enter patient information, credentials, encryption keys or attachments into the form.
3. A different MedBook operator with verification rights for that practice opens **Verification queue → Review pilot booking and data-handling sign-offs**. Verify the actual signed agreement and its scope before approving, declining or revoking. The approval action uses fresh MFA. The private history records actor, time and decision; it is not a substitute for obtaining consent or reviewing the written agreement.
4. Keep the public booking switch off until the authorized go/no-go. A published offering also needs a current, matching sign-off; without one, new online bookings are blocked. Changes to displayed terms or credential revisions can require a new submission. Treat changes to the agreed notice or operational policy as a reason to close the old approval and submit a new one; the form does not implement record retention or configure backups automatically.
5. If approval is withdrawn, the reviewer revokes it. New public bookings stop; previously booked visits and private staff follow-up are not cancelled. Handle affected patients through the agreed process.
