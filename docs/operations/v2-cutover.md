# MedBook V2 production cutover procedure

Status: **blocked; do not execute yet**. Prepared 14 December 2026 on `codex/medbook-v2`, draft PR #4. `IMPLEMENTATION_STATUS.md` is the authoritative acceptance record. This procedure describes the deployment gate; it is not an approval to merge, migrate or deploy.

## Known production baseline

- The observed Vercel project is `medbook`. On 13 December 2026 its READY production deployment was legacy `main` commit `2be308a`; production has no `MEDBOOK_V2_*` environment configuration. Recheck these facts at the freeze.
- The observed Neon production project is `medbook-production`, default branch `production`. Legacy public tables and migrations remain untouched. A historical 29 November snapshot restored to an expiring branch, but it is not a current independent backup. A fresh snapshot request hit the current snapshot limit.
- The V2 target is the reviewed, frozen SHA from draft PR #4; resolve and record the final SHA after acceptance. The preservation tags `pre-v2-production-2026-12-13` and `pre-v2-main-2026-12-13` identify the old deployments.
- `db/v2/001`–`027` are the current V2 migration set. Migration 027 grants the trusted booking role limited consulting-location reads. The target includes only `app/api/v2` routes and V2 screens. Recount migration files before freeze.

## Hard gates before a production mutation

1. **Current independent recovery:** obtain an encrypted, independently stored backup of the current production database; record storage owner, encryption-key custodian, retention and access policy. Restore it into an isolated database, compare table/row counts and constraints with source, and measure backup age and restore time against owner-approved RPO/RTO. Do not replace the 29 November snapshot or restore over production.
2. **Legacy data disposition:** classify existing clinic, practitioner, patient, appointment, billing and audit rows. Record which remain read-only in legacy, which require consented migration and which must stay accessible during rollback. No automatic legacy row migration is implemented. Approve a mapping and reconciliation method before any V2 launch that promises access to those records.
3. **Identity and authorization:** designate a real, verified Cipher Technologies administrator and approve the narrow grants. Enroll with `scripts/v2-admin-enroll.mjs` from a restricted operator machine using the owner URL and factor key. Securely transfer the one-time authenticator setup file, delete it after setup, prove MFA, grant denial and recovery/rotation. Do not seed fictional accounts.
4. **Private documents:** configure the private bucket `medbook-v2-private-evidence` with separate restricted credentials, an HTTPS endpoint and a recorded retention/deletion policy. Verify real-bucket write, read, denial of public access and authorized retrieval. Run the scanner on a private host with loopback ClamAV, scanner DB role, evidence key and monitoring. Prove clean, malicious and unavailable outcomes; unavailable stays quarantined.
5. **Email:** verify the existing Resend sender domain, supply the restricted sending key, register the signed webhook at `/api/v2/email/webhook`, and supply its signing secret. Send only to controlled recipients. Prove verification/reset/guest links, event delivery, bounce/failure, retry and token expiry.
6. **Lifecycle:** provide a private scheduler/worker host for `npm run maintenance:v2-run` and `npm run scanner:v2-run`. Configure the separate auth, mailer and scanner roles. Prove request expiry, reminders, outbox drain, trial/paid expiry and monitoring at an interval accepted by the owner. Route nonzero worker exits and stale-run/backlog thresholds to an approved alert destination and prove receipt. The retired legacy Vercel cron and monitor are not V2 operations.
7. **Commercial and legal:** approve real receiving-account instructions, payment attestation process, dispute handling, document retention, and privacy/terms URLs. Enroll a finance administrator with MFA. Verify one controlled real-money payment only after the owner provides approved instructions. Do not fabricate a payment.
8. **Staging acceptance:** run the final regression suite and visual guide against an isolated copy with the production-shaped configuration. Check the actual domain, role separation, webhook, storage, scanner, worker and rollback drill. Keep any test accounts and data out of production.

## Configuration inventory

Use `.env.example` for names and formats. Keep secrets in the operator/hosting secret manager; never commit or paste them into logs.

| Component | Required configuration | Location |
| --- | --- | --- |
| Next.js V2 app | `MEDBOOK_V2_AUTH_DATABASE_URL`, `MEDBOOK_V2_WEB_DATABASE_URL`, `MEDBOOK_V2_PUBLIC_DATABASE_URL`, `MEDBOOK_V2_PUBLIC_ORIGIN`, `MEDBOOK_V2_ADMIN_FACTOR_KEY`, `MEDBOOK_V2_EVIDENCE_KEY` | Vercel production after gates |
| Email | `RESEND_API_KEY`, `MEDBOOK_V2_EMAIL_FROM`, `RESEND_WEBHOOK_SECRET`, `MEDBOOK_V2_MAILER_DATABASE_URL` | App webhook and private mail worker |
| Evidence | `MEDBOOK_V2_STORAGE_BUCKET`, `MEDBOOK_V2_STORAGE_ENDPOINT`, `MEDBOOK_V2_STORAGE_REGION`, `MEDBOOK_V2_STORAGE_ACCESS_KEY_ID`, `MEDBOOK_V2_STORAGE_SECRET_ACCESS_KEY` | App and private scan worker |
| Operations | `MEDBOOK_V2_OWNER_DATABASE_URL`, `MEDBOOK_V2_SCANNER_DATABASE_URL`, `MEDBOOK_V2_CLAMD_PORT` | Restricted operator/worker hosts only |
| Publication | `MEDBOOK_V2_CRAWLABLE=0` until public acceptance; approved legal notice URLs | App |

Do not set `MEDBOOK_V2_EMAIL_MODE=preview`, `MEDBOOK_V2_DEV_CLEAN_SHA256` or `MEDBOOK_V2_EVIDENCE_DIR` on production. The app already rejects local evidence storage and fictional clean-file shortcuts under `NODE_ENV=production`.

## Rehearsal and launch sequence

1. Freeze a reviewed PR SHA and record it with the legacy deployment SHA, current production schema count and change window. Require all hard gates above to be signed off in `IMPLEMENTATION_STATUS.md`.
2. Pause legacy writes for the agreed window. Take and verify a fresh independent backup. Restore it to an isolated rehearsal database and execute the cutover there first.
3. With the **owner** URL for that isolated database, run `npm run db:migrate:v2` to print a plan, confirm only `db/v2` files appear, then run `npm run db:migrate:v2 -- --execute`. Run the plan again and require zero pending. The migrator records SHA-256 per file and refuses drift or preexisting V2 users without its ledger.
4. On the isolated rehearsal, configure restricted role URLs and external integrations. Run focused auth, booking, verification, subscription, evidence, notification and role-isolation tests, then desktop/mobile smoke checks. Confirm the V2 roles cannot read legacy data.
5. Recheck live production deployment and database identifiers. After the owner authorizes the final change, repeat the verified backup and V2-only migration plan/apply against production. Do not run legacy migration scripts. Preserve old tables and historical rows unchanged.
6. Configure production V2 secrets, scheduler and scanner. Deploy the frozen reviewed SHA behind a controlled release gate. Keep `MEDBOOK_V2_CRAWLABLE=0` until public acceptance. Enroll real administrators offline, verify MFA and scoped queues.
7. Send controlled email to test recipients; check signed webhook results, outbox retry/backlog and bounce handling. Verify private storage, clean-scan gate, trial/entitlement gates, public listing visibility, guest booking and existing appointment access. Record timestamps, evidence and owner decision.
8. Open public access only after the smoke test and data-disposition decision. Enable crawling only after approved legal copy and public discovery are accepted. Monitor booking failures, mail backlog, scan quarantine, worker exits, database errors and support cases through the launch window.

## Rollback and recovery

- If failure occurs before V2 accepts live writes, restore the prior Vercel legacy deployment and routing. Leave the new `medbook_v2` schema intact for investigation; do not drop tables or use a destructive reverse migration.
- Once V2 accepts bookings, simply redeploying legacy would hide those new appointments. Stop V2 booking writes, export/reconcile the V2 booking and identity changes with the owner, notify affected users through approved channels and then decide whether to roll back code or fix forward. Preserve the V2 database and evidence bucket.
- For database corruption or loss, restore the most recent verified **independent** backup into a new isolated database, verify counts and constraints, then promote using the owner-approved recovery procedure. Never restore over the live database without a separate incident decision.
- Record the actual recovery point, elapsed restore time, V2/legacy row comparison and final deployment SHA in `IMPLEMENTATION_STATUS.md`.

No production change has been performed by this document. The branch stays draft until every production-blocking gate is evidenced.
