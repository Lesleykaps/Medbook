# PRD v2 candidate verification

All engineering evidence here uses fictional accounts and local PostgreSQL. It complements the original [UX acceptance matrix](release-qa.md), [route inventory](route-inventory.md) and [release handover](../prd-v2-candidate.md). The current production database and merchant integrations are outside this exercise.

| Boundary | Reproducible check | Evidence |
| --- | --- | --- |
| Clinic isolation | Two real non-owner database sessions, overlapping staff IDs, separate clinic exports, one patient switching clinics | [Database isolation test](../../tests/clinic-isolation.test.ts) |
| Waitlists and cash | Two interested patients, one successful booking, next opening for the other patient. Scoped cash collection, duplicate submission, refund, overpayment and foreign receipt denial | [Growth and retention scenarios](../../tests/growth-and-retention.test.ts) |
| Privacy | Patient-only diary download, audit entry, review reason/date, enforced hold, separate release and recorded outcome | [Privacy scenarios](../../tests/growth-and-retention.test.ts) |
| Mobile delivery | Explicit consent per channel, clinic attestation of number control, no send to another workspace, monthly limit under concurrency, provider status polling, ambiguous handoff suppression and changed-number withdrawal | [Adapter and worker test with a simulated provider](../../tests/mobile-notices.test.ts) |
| Privileged access | Enrollment bound to the password session, token rotation, revocation of old sessions, one-use recovery, scoped owner policy and voluntary practitioner enrollment | [Clinic MFA scenarios](../../tests/staff-mfa.test.ts) |
| Directory | Withdrawals, credential and practice eligibility, independent review of clinic information, declared plan, language, maximum fee and availability filters | [Public projection tests](../../tests/publications.test.ts) |
| Migration | Existing confirmed and cancelled visits survived an upgrade from the six-migration tagged pilot. Rerunning the full 25-migration chain preserved the original records. | [Upgrade result](evidence/candidate/pilot-upgrade.json) |
| Dependency audit | The production dependency tree resolves cross-spawn 7.1.2. The post-update npm registry audit reported zero findings. | [Pinned dependency tree](../../package-lock.json) · [Upstream advisory](https://github.com/advisories/GHSA-ghv9-86vm-4v8m) |

Public-site guidance is factual product copy. The clinic still needs its legally reviewed documents, real provider credentials, clinical and privacy owners, approved key custody, recurring production backup decision and field usability checks. The provider adapter has no live delivery evidence in this run. No production release sign-off is implied.
