# MedBook one-practice pilot: launch status

**Decision: keep new public bookings off.** This is the checklist to work from.
A fictional test pass does not authorize real patient traffic. Follow the
[release runbook](production-release-runbook.md) for deployment and incident steps.

## Done or verified

| Area | Verified result | Boundary |
| --- | --- | --- |
| Production baseline | PR #2 (`01b2ab9`) was deployed; the release preflight passed and the production PostgreSQL migration ledger recorded all 29 expected migrations. | The reviewed migration ledger is not proof of the deployed connection string. |
| Booking lifecycle | Protected staging exercised fictional guest booking, recovery, request/withdrawal and signed-in patient signup. On production-baseline code in an isolated local rehearsal, patient, practitioner and reception views agreed after approval, rescheduling and cancellation. | Do not repeat these checks from scratch; recheck them on the chosen release if affected, on the final pilot smoke test. |
| Verification email | A signup in a protected staging build triggered one real transactional email to the test inbox. The received link opened the intended fictional booking and rejected reuse. The temporary key was revoked and the dedicated sender domain was verified. | Staging-only operator controls, demo identities, and temporary credentials are excluded from production. Approved production mail configuration and operational delivery checks are still required. |
| Application rollback | An isolated release-switch rehearsal recovered signup and preserved both tested fictional appointments and clinic access boundaries on the same database. | No live traffic switch or live database restore was performed. Do not use the older pre-pilot deployment as a rollback target merely because the hosting provider lists it; it lacks current booking safeguards. |
| Backup preparation | Private EU-restricted R2 storage is set up, with 14-day protection and expiry. A daily encrypted-backup runner passed a fictional isolated restore with 29 migrations and detected corruption or stale backups. | No production export is scheduled, no production archive was created and no production restore was undertaken. |

## What remains before go-live

1. **Backups and incident ownership.** Choose and approve an EU runner, name a
   recovery-key custodian and on-call alternate, and wire failure/freshness alerts.
   Verify one genuinely scheduled encrypted production archive and an authorized
   restore into an isolated target. Record recovery time and recovery point.
2. **First practice and independent approval.** Verify the practice, practitioners,
   services, fees, hours and email/cancellation/support policies. Document the
   patient-notice and privacy sign-off, front-desk fallback, and the responsible
   operator. Record practice owner sign-off and independent, practice-scoped
   reviewer approval. See the [pilot sign-off](pilot-clinic-signoff.md).
3. **Final release and rehearsal.** Verify the approved candidate, production
   database mapping and migrations, sender configuration and credential scope,
   booking queue/recovery monitoring, and the exact safe rollback target. Run
   the final phone smoke on a protected matching build with fictional data,
   including booking, approved-sender email and reception follow-up. Do not
   enable payments or unrelated messaging as part of this gate.
4. **Explicit one-practice go/no-go.** After all three items above pass, obtain
   launch authorization, then open only the approved practice and monitor the
   first staffed booking window. A code deploy is not approval to open bookings.

Keep runtime settings and provider credentials in the appropriate operations
systems. Do not copy Test Lab routes, payment simulators, fake identities,
operator rehearsal fields or transient verification credentials into live code.
