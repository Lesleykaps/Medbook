# PRD v2 candidate verification

All engineering evidence here uses fictional accounts and local PostgreSQL. It complements the original [UX acceptance matrix](release-qa.md), [route inventory](route-inventory.md) and [release handover](../prd-v2-candidate.md). The current production database and merchant integrations are outside this exercise.

## Local acceptance results · 1 December 2026

The domain suite passed 107 tests against disposable PostgreSQL. The optimized build, TypeScript, ESLint, guest homepage/sign-in gate and public directory/registration route checks passed. The new browser journey exercised nine interfaces at 320, 390, 768, 1440 and 1920 pixels. All 45 screen/width combinations passed the automated checks for horizontal reflow, configured axe rules, control targets and readability. The downloaded QR decoded to the selected doctor's booking entry. Withdrawal removed the clinic's link and returned 404 for both its QR and the previously printed booking destination. [Browser results](evidence/candidate/verification.json) · [Mobile sharing view](evidence/candidate/share-booking-390.png)

| Unchanged workload | Run 1 | Run 2 |
| --- | ---: | ---: |
| Booking submission p95, 24 successes in groups of 6 | 882 ms | 872 ms |
| Directory read p95, 90 samples | 262 ms | 252 ms |
| My appointments read p95, 90 samples | 246 ms | 233 ms |
| Clean database restore through authorized application reads | 14.85 s | 13.99 s |

Both runs recovered a lost booking acknowledgement without creating a duplicate. Each restored 25 appointments and 25 payment records and compared 81 tables and 877 constraints. The production database and its recovery point were outside this drill. [First load and recovery drill](evidence/candidate/load-and-restore-1.json) · [Second drill](evidence/candidate/load-and-restore-2.json)

The broader regression matrix passed 64 screen/width checks and five guest journeys across Chrome, Edge, Firefox, WebKit with iPhone 13 emulation and Chrome with Pixel 5 emulation. It covered public pages, patient checkout, the clinic diary, reception and governance. These runs used the local fictional practice. Physical devices and human screen-reader sessions remain field acceptance items. [Cross-browser results](evidence/candidate/browser-matrix.json)

The dedicated clinic, billing, provider onboarding and platform browser suites also passed. They exercised branch scheduling and access, manual invoicing and receipt reconciliation, a provider’s private setup and review, and the platform’s credential suspension and follow-up workflow. Each ran against a disposable local database. [Practice journey](evidence/practice-journey.cjs) · [Billing journey](evidence/billing-journey.cjs) · [Provider onboarding](evidence/provider-onboarding.cjs) · [Platform governance](evidence/governance-journey.cjs)

## Cold mobile measurements

Each sample used a fresh Chromium context at 390 × 844 pixels, disabled HTTP cache, 4× CPU slowdown, 150 ms latency and 1.6 Mbps download. LCP records the largest contentful paint. The two booking rehearsals separately recorded the first visible, enabled appointment-time option. The broader patient checkout used the persistent fictional review clinic on port 3476.

| Journey | Run 1 | Run 2 | Run 3 |
| --- | ---: | ---: | ---: |
| New patient checkout · LCP | 1.348 s | 1.296 s | 1.264 s |
| New patient checkout · first available time rendered | 2.401 s | 2.105 s | 1.568 s |
| Request-to-book checkout · LCP | 1.348 s | 1.336 s | 1.364 s |
| Request-to-book checkout · first available time rendered | 1.674 s | 2.119 s | 2.191 s |
| Homepage · LCP | 1.964 s | 1.716 s | 1.636 s |
| Public directory · LCP | 1.248 s | 1.232 s | 1.228 s |
| Patient checkout · LCP | 1.400 s | 1.288 s | 1.288 s |

The first new-patient baseline peaked at 2.744 seconds. The page now verifies the patient and offering, displays the practitioner, fee and applicable approval terms, and streams current times through a separate restricted clinic transaction. The booking action revalidates the selected time. The homepage can accept a search query while clinics and locations load. Its mobile photograph transferred 15,642 bytes in each sample, down from the 68,390-byte original. [Before the checkout changes](evidence/candidate/mobile-registration-baseline.json) · [New-patient checkout and visible times](evidence/candidate/mobile-registration.json) · [Request-to-book and visible times](evidence/candidate/mobile-request-booking.json) · [Homepage, directory and returning patient](evidence/candidate/mobile-public-and-checkout.json)

A second run enforced the LCP and layout-shift budgets on all three routes. Its slowest of nine cold navigations reached LCP in 1.860 seconds. [Repeat run with budgets enforced](evidence/candidate/mobile-repeat.json)

## Coverage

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
