# MedBook V2 production cutover procedure

Status: **blocked; do not execute yet**. Prepared 14 December 2026; reviewed 26 December 2026 on `codex/medbook-v2`, draft PR #4. `IMPLEMENTATION_STATUS.md` is the authoritative acceptance record. This procedure describes the deployment gate; it is not an approval to merge, migrate or deploy.

## Known production baseline

- The observed Vercel project is `medbook` (`prj_2ZuBTXFEgf5HDzsxgfMQ1LDMqjZM`), read-only rechecked on 24 December 2026; its legacy production deployment and environment must be inspected again at freeze. The dedicated `medbook-v2-staging` project is the only current V2 staging URL. The original project's protected branch Preview is superseded and must not receive worker or webhook traffic.
- The observed Neon production project is `medbook-production` (`winter-lab-69784534`), read-only project listing reconfirmed 24 December 2026; the previously observed default branch is `production`. No production rows or schema were changed in this review. Legacy public tables and migrations remain untouched. A historical 29 November snapshot restored to an expiring branch, but it is not a current independent backup. A fresh snapshot request previously hit the snapshot limit.
- The V2 target is the reviewed, frozen SHA from draft PR #4; resolve and record the final SHA after acceptance. The preservation tags `pre-v2-production-2026-12-13` and `pre-v2-main-2026-12-13` identify the old deployments.
- `db/v2/001`–`027` are the last applied staging migration set. Migration 027 grants the trusted booking role limited consulting-location reads. The target includes only `app/api/v2` routes and V2 screens. Recount migration files and compare checksums at freeze.

## Required decisions, owners and recovery targets

The founder set a **four-hour production RPO** and **eight-hour production RTO** on 26 December 2026. The initial proposal is **30 days of rolling encrypted backups**, pending the final retention review. This is a target, not a measured production guarantee. The founder is the initial backup, finance and platform administrator and will hold recovery keys in their password manager. The founder must name a secondary recovery-key custodian or approve a documented emergency-access arrangement. Operational alerts go to `kapembezalesley@gmail.com`. Preserve historical MedBook data without migration or deletion until a separate plan is approved. The first release is a controlled pilot for approximately 5–10 independent practitioners, with the existing 14-day first-publication trial and US$40 monthly subscription.

The staging encrypted backup and separate database restore on 24 December completed in about 82 seconds and restored 27 migrations, six fictional users and five appointments. Its prior **scheduled** backup was about 20 hours earlier; the current GitHub timetable demonstrably fails the four-hour RPO. This small staging database restore alone does not validate the eight-hour **full-service production** RTO. Before release, capture an encrypted independent production-sized database backup and private document export on an isolated rehearsal resource, restore both, decrypt representative documents, compare row/object counts and checksums, and measure from declared outage to working app and user access. Record oldest missing transaction and total elapsed time. Never use the live database as the restore destination.

**Preferred pilot option, pending purchase approval:** a 4 GiB / 2 vCPU [DigitalOcean Basic Droplet](https://www.digitalocean.com/pricing/droplets) at **US$24/month**, plus a separate private [Spaces bucket](https://www.digitalocean.com/pricing/spaces-object-storage) at **US$5/month** for independent encrypted database/document backups: **US$29/month before tax and usage above included limits**. Confirm the exact checkout price and available region before purchase. The worker runs a locked reviewed V2 revision, PostgreSQL client, Node mail/maintenance commands and loopback ClamAV under separate unprivileged accounts. Use `systemd` timers with persistent catch-up: maintenance every 15 minutes, scanning every 15 minutes, encrypted database and document backups every two hours, availability checks every five minutes. Serialize scanning/backup as needed after a 4 GiB memory test. Keep secrets in root-readable environment files or an approved secret manager, restrict egress/storage keys, disable public ClamAV access, patch the OS and ClamAV signatures, and monitor disk and memory. Upload backups to the separate private bucket; enforce the proposed 30-day retention only after owner review. Use the free [Healthchecks.io Hobbyist tier](https://healthchecks.io/pricing/) for independent missed-heartbeat alerts and configure the approved inbox; the staging GitHub workflows already support optional private heartbeat URLs. A server failure then produces an alert even if its own timer cannot run. An isolated full recovery drill must validate the 4h/8h targets before launch.

| Alternative | Expected monthly cost | Trade-off |
| --- | --- | --- |
| Existing GitHub Actions cron and Vercel Preview | No new subscription within current allowances | Scheduled backup starts have been roughly 7–8 hours late and hourly windows missed; cannot meet the four-hour RPO as observed. Existing operations repository remains a manual fallback. |
| Free [cron-job.org](https://cron-job.org/en/faq/) external triggers with existing GitHub runners | US$0 for scheduling; runner usage subject to GitHub allowance | Can trigger on time but does not host private ClamAV or backups. A secure dispatch proxy and restricted credentials would be needed; do not place GitHub or Vercel bypass secrets in a public job URL. Needs its own missed-trigger monitoring. |
| [Railway Hobby](https://docs.railway.com/pricing/plans) scheduled container jobs | US$5/month minimum plus metered usage | Can run short-lived jobs, but ClamAV installation/signature startup and memory must be sized and billed; [overlapping cron runs may be skipped](https://docs.railway.com/cron-jobs). Cost and RPO are less predictable until load-tested. |
| Dedicated 4 GiB worker plus separate backup bucket (preferred) | US$29/month baseline before tax/overage | Predictable timers, persistent ClamAV and independent storage; requires OS patching, secret management and an independent heartbeat. |

No additional service has been subscribed to or purchased. The owner must approve the US$29/month baseline and any separate storage/egress overage before provisioning. If the approved backup bucket already exists in a genuinely independent account, reuse it and omit the US$5 Spaces charge after an access and restore check.

## Exact production readiness checklist

| Gate | Evidence required before production authorization | Owner input/secret location |
| --- | --- | --- |
| Database recovery | Fresh encrypted independent dump, separate-account retention, isolated restore of current production, row/constraint comparison and measured **≤4h RPO / ≤8h RTO** | Founder oversees backups; review proposed 30-day retention, name secondary key custodian and provide restricted backup destination/credentials via secret manager |
| Document and key recovery | Export encrypted private objects, object inventory/checksums, isolated decrypt/retrieve drill, evidence-key and TOTP-factor-key recovery/rotation procedure | Approve document retention and custodians; supply private bucket/key permissions without pasting secrets into chat |
| Database isolation | Inventory production project/branch/database, test owner migration plan on restored copy, apply only checksum-verified `db/v2` files, create restricted web/public/auth/mailer/scanner roles, prove legacy table denial | Provide temporary owner access for rehearsal and distinct role credentials at release gate |
| Hosting | Freeze reviewed SHA; configure production-only app, role, origin, factor, evidence, bucket and crawl variables; protect prelaunch URL; verify no staging keys or fictional fixtures | Grant production project configuration access only at approved release window |
| Email | Production-domain sender, restricted production Resend key, signed webhook secret and endpoint, controlled verification/reset/guest delivery and failure-event check | Approve sender and test inbox; enter production secrets directly in Vercel/worker secret managers |
| Scanner and scheduling | Private ClamAV with current signatures, clean/malicious/unavailable drills, quarantine enforcement, worker freshness and independent heartbeat/alert delivery | Approve host/interval and any paid spend before purchase; name operator and alert recipient |
| Administrator and finance | Real production admin identity/MFA, least-privilege grants and recovery; approved US$40 receiving instructions, finance verification, reconciliation and dispute procedure | Founder initially owns administration and finance; approve bank/payment instructions and later delegates; no fictional or live production payment assumed |
| Historical data and legal | Signed legacy row disposition and rollback access plan; approved privacy, terms, notices and retention | Founder/legal review and explicit decision on historical clinics, practitioners, patients and appointments |
| Launch and rollback | Final staging cross-role/mobile/human accessibility pass; frozen SHA, change window, current backup, migration rehearsal, monitored canary, rollback/export drill after first V2 write | Founder acceptance and explicit production release approval |

Keep production secrets separate from staging, assign the minimum database role to each process, and verify access denials before opening public routes. Record the exact target SHA, migration checksums, backup artifact location, key custodian, recovery metrics and approval in `IMPLEMENTATION_STATUS.md` at the release freeze.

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
