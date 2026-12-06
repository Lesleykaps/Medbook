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
