# MedBook production release runbook

A green workflow confirms the tested commit; it does not authorize a database
migration, publication, real patient booking, external delivery, or live
payments. Record a distinct human go/no-go before each environment promotion.

## Release record

Keep the release record in a restricted operations workspace, not this
repository or an issue. Record the reviewed commit, required-check URL, staging
deployment and database identities (not connection strings), migration IDs,
backup and restore drill references, publication scope, verification results, and
the approvers listed below. Do not attach patient details, real references,
credentials, or screenshots of private visits.

- Release operator: runs staged checks, records the exact commit and can halt
  promotion.
- Clinic owner: signs off on practice, staff, fees, availability, and who
  monitors booking requests and manages patients during an outage.
- Privacy or security owner: approves the data-handling, access, recovery and
  incident procedures before live use.
- On-call owner and backup: receive technical alerts, can pause new bookings and
  know how to escalate to the clinic.

## Before promotion

- [ ] Protect the production branch and require the **Booking checks / verify**
  job against the release commit. Verify the check is required in repository
  settings; the workflow's existence alone does not enforce this. Run **Release preflight** on main for the full reviewed SHA. It checks the latest matching main push and its exact attempt and critical tests; pending, failed or old evidence blocks preflight. Use an
  explicitly authorized production promotion of that same commit. Do not let a
  successful preview or an automatic Git deployment substitute for the gate.
- [ ] Review the production dependency audit and document fixes or reviewed
  exceptions. Minimum code checks: domain and clinic-isolation tests, lint,
  production build, homepage smoke, built public and patient route checks, and
  typecheck. Review [candidate evidence](design/candidate-checks.md) separately
  from results for this release.
- [ ] Keep staging isolated from production data and credentials. Verify the
  intended PostgreSQL cluster, migration role, and least-privilege clinic,
  service and worker roles without printing their credentials. Exercise
  two-workspace isolation and privileged-account recovery in approved staging.
  See [clinic isolation](design/clinic-isolation.md).
- [ ] Verify the latest automatic backup exists. Restore an approved snapshot
  into an isolated target, never over production for a drill. Confirm migrations
  and database role grants, the approved process for separately held recovery
  keys, and sample authorized application reads. Record measured recovery time
  and recovery point against the agreed targets. Confirm compatible rollback
  before migrating; schedule the change with the clinic.
- [ ] Verify production queue topic and worker configuration, and the
  authenticated recovery cron's success without printing its authorization
  secret. In staging, with synthetic records and no real delivery, observe a
  normal notification, a delayed or failed job, and recovery after a missed
  wake-up. Alert the on-call owner on overdue job age, a stalled worker, or
  repeated errors; choose thresholds based on clinic response times. A daily
  cron alone does not meet a short reminder deadline. Check alert delivery and
  ownership, and never put a patient's contact data or reason in alert payloads.
- [ ] Check the approved privacy notice, terms and support channel. Require
  named clinic and privacy sign-off on the verified practitioner, approved
  publication, patient contact channel, retention, access and incident
  procedures. Check the published fee, currency, location, working hours and
  the difference between a requested and confirmed visit.
- [ ] Rehearse one complete booking, staff lookup, change and cancellation using
  fictional identities in staging on a representative phone. Confirm that the
  same reference, time, fee and status appear in the patient and clinic views.
  Do not create synthetic visits in the live clinic diary unless separately
  authorized by the clinic and operator with a documented cleanup plan.

## Promote and observe

1. Leave `MEDBOOK_PUBLIC_BOOKING` unset so public booking starts disabled.
   Keep live wallet payments and
   outbound WhatsApp off for the first pay-at-clinic pilot unless separately
   approved. Do not bypass clinic or practitioner verification.
2. After approval, migrate via the named migration operator if required, verify
   the intended schema and promote only the reviewed commit. Verify the
   production alias, homepage, status of publishing, queue and recovery job
   and error rates with read-only checks.
3. Verify that only the agreed clinic, branch and service are approved for the
   pilot. Set `MEDBOOK_PUBLIC_BOOKING=1` only after the operator and clinic lead
   record approval to open the booking channel. Give reception the manual fallback
   and escalation contact. Review aggregate bookings, delayed jobs and support
   issues during the agreed staffed window. Do not infer success from a
   deployment status alone.

## Halt and recover

- Unset `MEDBOOK_PUBLIC_BOOKING` to pause new public bookings on signs of unauthorized access, a mismatch in
  booking status or fees, duplicate bookings, or prolonged worker degradation.
  Keep existing visit records available to authorized clinic staff whenever
  safe, and direct the clinic through its approved manual fallback.
- Record the incident time, scope, release and owner using minimal operational
  metadata. If guest identity or access may have been affected, escalate to the
  security and privacy owners and have them assess the scope and appropriate
  session revocation; do not inspect or export patient records from broad logs.
- An application rollback requires a prior known-good deployment that remains
  compatible with the current database and environment. Do not roll back to an
  unsafe booking implementation simply because it is older. Keep booking paused
  until recovery is approved, use a forward fix for incompatible schema
  changes, and get explicit approval before any destructive rollback or live
  restore.
- In staging, and then through approved production checks, verify the affected
  path and preserve existing appointments and authorization boundaries. Resume
  only after the clinic and release owners record a new go decision.

See also the [detailed release gates](design/release-qa.md).

## Pilot data-handling gate

Apply migration 028 before deploying this version. Keep the public booking switch off until explicitly authorized. Under **Credential submissions**, the designated practice owner submits the [pilot sign-off](pilot-clinic-signoff.md); an independent, practice-scoped reviewer must verify and approve it under the platform **Verification queue**. Only the approved offering is eligible for new public bookings. Decline or revoke approvals that no longer match the agreed notice, storage plan or operating terms. This does not create a backup schedule, upload exports or certify legal compliance.

## Independent booking worker monitor

The existing queue and daily recovery job still process notifications; the independent monitor **observes and alerts**. It does not send or retry patient notifications. The private authenticated health route reports only counts and oldest ready age. It ignores future jobs, normal retry delay, obsolete notices and already resolved work. The check flags overdue ready work or holds after 10 minutes and current terminal notice failures seen in the last 30 minutes. A provider's “accepted” receipt remains distinct from “delivered.” With receipt tracking enabled, an accepted email that lacks a final receipt becomes actionable for monitoring after 23 hours plus the ready-age threshold; this is not counted as a provider failure.

The GitHub Actions workflow is off unless an authorized operator sets the repository variable `MEDBOOK_WORKER_MONITOR_ENABLED=1`. After a protected-staging rehearsal and production go-ahead:

1. Set `MEDBOOK_WORKER_MONITOR_ENABLED=1` and a new, random, separate `MEDBOOK_WORKER_MONITOR_SECRET` on the production app. Do not reuse `CRON_SECRET` or a staff credential.
2. In GitHub set secrets `MEDBOOK_WORKER_MONITOR_SECRET` (same read-only bearer), `MEDBOOK_MONITOR_ALERT_TO`, `MEDBOOK_MONITOR_ALERT_FROM`, and `MEDBOOK_MONITOR_RESEND_KEY` (a dedicated sending-only key approved for operator alerts). Do not copy shared email account administrative permissions. Coordinate the on-call and backup owners and use their approved alert destination.
3. Enable the workflow and verify normal operation and delivery to the named operator. It is scheduled at 15-minute intervals, but GitHub schedules can be delayed or disabled after inactivity; do not promise a hard response time. Enable operator notifications for workflow failures as a fallback if the alert sender also fails. Confirm staffing and test the timing before relying on it.
4. On an alert, check private worker logs, work age and reception's manual fallback. Pause new booking if the incident persists and reconcile only approved records. Restore or retry using the incident plan rather than blindly resending notifications. The alert carries no patient or appointment information, and repeat alerts use a 30-minute idempotency key.

To disable polling, unset the GitHub variable first, then turn off the app monitor route and revoke the separate secrets when no longer needed. The ordinary worker and daily recovery are unaffected.

## Booking email delivery receipts

Apply additive migration 029 before enabling the receipt endpoint. It records
only the last verified receipt timestamp on a notice, not webhook payloads,
addresses, subjects or diagnostic text. Reception → **Booking emails** shows
recent delivery outcomes for its own current bookings. An accepted email is not
delivered; confirmed delivery means the recipient's mail server accepted it,
not that the patient read it. Failed provider receipts retain the existing
follow-up and escalation path and cannot be resent through the retry button.

Keep the sender sending-only. Configure a **MedBook-only** Resend webhook for
`email.delivered`, `email.bounced`, `email.failed`, `email.suppressed` and
`email.complained`, and set its separate `MEDBOOK_RESEND_WEBHOOK_SECRET`.
Do not attach a shared account-wide webhook or reuse a secret between
environments. If the provider cannot isolate the MedBook events without a paid
change or extra access, leave the integration off. The route accepts only signed
events for tagged MedBook notices and matching provider IDs; do not relax
deployment protection for the site to reach the webhook. Use an approved scoped
ingress if required. The switch affects new tagged sends, not historical notices.
Drain accepted/in-flight sends before a rollout or key rotation: older messages
lack the new proof, and a changed tag would change an idempotent retry's payload.
Rehearse a delivered and failed email with fictional appointments through a
separate staging sender and approved test recipient before turning live receipts
on. Verify reception visibility, unrelated-event rejection and the operator alert
separately. No outbound permissions change is required by this code.
