# Release evidence and acceptance decision

The local provider acquisition package adds a public Pro overview and plan comparison, verified owner signup, and a private setup checklist connected to existing credential decisions and bookable hours. It is available for product review. [Implementation, limits and test evidence](provider-onboarding.md)

## Stage 3D decision · 30 November 2026

The redesigned candidate is ready for an observed clinic rehearsal with fictional appointments. Real-patient onboarding and a production release are on hold. The current matrix records all 25 functional scenarios, 20 redesign checks and 11 launch decisions, including which conclusions need an independent reviewer or the clinic. The worksheet can be filled on screen or printed. [Current release assessment](release-qa.md) · [Rehearsal worksheet](../../output/pdf/clinic-release-rehearsal.pdf)

The facilitator can start a private, dated practice with nine participant cards. The technical walkthrough followed one US$35 visit from patient checkout through reception, practitioner and owner views. Arrival and completion reached all four roles. A repeat check found the original visit, one payment, one confirmation and empty diaries for all five participants. In two six-patient runs, the revised booking response met the one-second local p95 target at 513 ms and 755 ms. The clinic’s observed session and release decisions are pending. [Facilitator guide](clinic-session.md) · [Verification record](evidence/clinic-session/verification.json)

## Original audit decision

The owner approved the UX-1 identity for local implementation. The baseline and package history below show the original findings and subsequent implementation evidence. [Local UX-1 report](ux1-foundations.md)

**Audit baseline only · 29 November 2026 · commit b70eba8.** Continue fictional local rehearsals. **No-go for real-patient marketplace launch, paid SaaS rollout or production deployment.** Unmet gates include verified listings, tenant/branch privileges and MFA, repeat-safe booking, real reception, clinic approval of policies/recovery, and audited subscription/admin operations.

## Executed checks

Package 3C adds local operator MFA, provider and facility credential decisions, private evidence, scoped operations and finance, support, and an audit trail. Its evidence covers T05, T06, T15, T20 and T25 on fictional records. Live operator enrollment, registry review and scanning remain launch decisions. [Governance candidate and evidence](platform-governance.md)

Package 3B adds local subscription invoicing, independent transfer review, receipts and server-enforced plan limits. The rehearsal covers mismatches, duplicate verification, expiry and a downgrade with active practitioners. [Billing candidate and evidence](practice-billing.md)

Package 3A has a local candidate for practice calendars, branch settings, staff authority and daily exports. It includes an isolated four-account browser rehearsal and database tests for concurrent reservations at two branches. [Practice operations and evidence](practice-operations.md)

Package 2D adds the local reception and messaging candidate. Its release notes distinguish the fictional end-to-end rehearsal, scoped database checks, accessibility scans and cold mobile measurements. [Reception release evidence](reception-and-messaging.md)

The UX-3 local candidate adds patient account and privacy controls, clinic-specific change rules, repeat-safe checkout, calendar export, and email verification and recovery. The three-role rehearsal used local fictional records. Clinic approval of booking policies, identity mail delivery and human usability testing remain release decisions. [Patient candidate, measurements and review limits](ux3-patient-portal.md)

The local UX-2 discovery candidate adds a completed guest-to-booking rehearsal, role-by-role screenshots, publication checks and mobile lab measurements. The results apply to the isolated fictional directory. A real listing still needs clinic verification and a separate release decision. [Local UX-2 verification](ux2-home-discovery.md#verification)

| Command or check | Observed result | Scope |
|---|---|---|
| npm test | 28 passed, 0 failed, 0 skipped in each of four independent runs | Fresh isolated PostgreSQL per run. Covers persisted booking, pilot access, availability, payment sandbox, notices and lifecycle. [Test names](evidence/checks/test-names.txt) · [Repeat-run observations](evidence/checks/test-runs.json) |
| npm run lint | Passed, exit 0 | ESLint on app, components, lib, scripts, tests. |
| npm run build | Passed, exit 0 | Optimized Next webpack build. 23 explicit application routes plus the not-found fallback. |
| node --test tests/public-home.test.mjs | 1 passed, 0 failed | Guest homepage and guarded clinic destinations in built app. This is separate from the 28. |
| npm run typecheck | Passed, exit 0 | TypeScript no-emit including generated route types after build. |
| node --import tsx docs/design/evidence/capture.cjs | Completed. 7 recorded journey checks, three other browser sign-in checks, 69 images, 46 axe scans and 6 slow-load samples. | One synthetic local clinic. Contains a real database write and DB readback. Chrome, Firefox, Edge, WebKit. [Raw results](evidence/checks/before-browser.json) |
| Same browser harness with MEDBOOK_AUDIT_RETURN_LINKS=1 | Confirmed two visible defects. Six additional images and four axe scans. | Opening an obsolete register bookmark selects another visit within the clinic. A focused cancelled clinic visit is mislabeled as a test payment. [Observed results](evidence/checks/before-return-links.json) |
| npm audit --omit=dev --json | 7 advisory findings, 4 high, 3 moderate, 0 critical | Production dependency tree, not proof of runtime exposure. Triage versions/reachability and verify queue/gateway behavior after fixes. [Package summary](evidence/checks/dependency-summary.json) |

The browser run activated three distinct identities, used the patient booking form, and verified one DB appointment with the same reference and due-at-clinic payment in practitioner and clinic details. Patient cancellation persisted cancelled and void. Wrong-role attempts returned to the correct home. Guest deep links preserved the allowed search return. Signed-out appointment revisits redirected to access. Current support for the clinic receptionist required by the PRD goes beyond this existing clinic administrator account.

At this same source commit, Booking checks previously failed in the concurrent same-target reschedule integration case, then passed on a rerun. The present passing run does not resolve the race. Add an explicit operation-key invariant and repeat concurrent move tests before release. [First CI attempt](https://github.com/Lesleykaps/Medbook/actions/runs/46303348980/attempts/1) · [CI rerun](https://github.com/Lesleykaps/Medbook/actions/runs/46303348980/attempts/2) · [Local test](../../tests/appointment-lifecycle.test.ts)

No production mutation, external delivery or gateway charge was made for this audit. The 75 screenshots, measured JS/hero sizes, contrast findings and hardware boundaries are documented in [visual QA](visual-qa.md). Review the [route inventory](route-inventory.md) to distinguish real vs demo entry points.

## §17 functional acceptance

Status reflects actual scope. An existing, narrower test is named when the complete PRD scenario still lacks implementation or evidence. Source suites include [booking](../../tests/booking.test.ts), [availability](../../tests/availability.test.ts), [identity and pilot](../../tests/pilot.test.ts), [lifecycle](../../tests/appointment-lifecycle.test.ts), [gateway](../../tests/paynow.test.ts), [integration](../../tests/paynow-integration.test.ts) and [wallet simulation](../../tests/wallet-booking.test.ts).

| ID | Scenario | Status | Evidence or missing proof |
|---|---|---|---|
| T01 | Two patients request overlapping slots simultaneously | Partial | Concurrent fixed-slot attempts reserve once. Only one actor in that specific test. Cover two distinct patients, overlapping ranges, different starts and UI alternatives. |
| T02 | Patient modifies appointment ID in API request | Partial | Cross-account reads/cancel/slot changes denied in repository integration tests. Add direct, signed-in HTTP action/detail cases for every new endpoint. |
| T03 | Clinic A staff attempts Clinic B data access | Partial | Workspace scoping checked in pilot/store tests. DB has no row-level policies. Add two named clinics, mixed branch memberships, DB-boundary and export tests. |
| T04 | Receptionist requests clinical note endpoint | Gated / no surface | No clinical notes store or endpoint and no separate receptionist role. Establish negative contract when introducing reception. Keep clinical feature disabled. |
| T05 | Unverified provider attempts public listing | Missing | Directory is currently private. Implement approval predicate and assert only eligible published records appear without sign-in. |
| T06 | Credential expires or provider suspended | Missing | No credential expiry/suspension state or affected-appointment workflow. Test invalidation at read and commit time. |
| T07 | Booking submitted twice with same idempotency key | Missing | Unique reservation can reject a competing request. No durable operation key returning the original answer/notice on a repeated submit. |
| T08 | Rescheduling fails because new slot was taken | Partial | A doctor move is transactional. Blocked/revision checks and retained payment covered. Add contested-destination failure preserving old slot, independent requests and repeated CI race regression. |
| T09 | Practitioner works at two branches | Missing | Doctor belongs to one clinic per workspace, fixed-duration slots. No shared multi-location time-range exclusion test. |
| T10 | Reminder provider unavailable | Partial | Worker retries, previous notice suppression and booking survival are covered. Operational alert, exhausted retry queue and redacted failure drill missing. |
| T11 | Replayed or forged payment webhook | Pilot sandbox passed | Signature/status/amount/reference, duplicate and late notification handling covered in Paynow tests. No live merchant or platform-subscription webhook certification. |
| T12 | Payment amount/currency differs from invoice | Partial | Sandbox mismatched amount rejected. USD-specific wallet configuration covered. No platform invoice, cross-currency settlement exception or reconciliation operator test. |
| T13 | Subscription expires | Missing | No subscription/trial/grace workflow or entitlement matrix. Verify existing appointment access, cancellation and permitted export after expiry. |
| T14 | Staff role revoked during active session | Partial | Named account reset/sign-out and session revocation exist. No scoped staff membership revoke-during-session scenario. |
| T15 | Malicious/private document upload | Missing | Upload feature absent. Private quarantine, signed viewer, scan, rejection and denied object retrieval must pass before accepting evidence. |
| T16 | Account deletion request with retention obligation | Missing | No verified data request, tracking, retention hold or disposition. Create fixture with a retention obligation. |
| T17 | Private page viewed then user logs out | Partial | After sign-out a fresh navigation redirected to sign-in. Private visits returned no-store. No service worker observed. Test history/back-forward cache, multiple tabs, shared devices and offline on actual browsers. |
| T18 | Mobile slow connection or failed request | Partial | Throttled cold navigations and existing UI/server errors tested. Add dropped acknowledgement during submit, offline return, duplicate retry and preserved input. |
| T19 | Restore backup into isolated environment | Historical partial | Prior fictional snapshot restored on a separate branch and matched all 18 app tables/six migration records. No recurring backup, measured RPO or timed RTO in this audit. |
| T20 | Admin alters verification/subscription/role | Missing | No platform override/change audit schema or privileged action flow. Verify append-only actor/reason/outcome including denied attempts. |
| T21 | Search returns zero doctors | Pilot passed | No-match query produced an honest zero and working reset in a private clinic. Repeat against approved guest directory, including an empty published inventory. |
| T22 | Patient receives cancellation | Pilot partial | Browser cancellation persisted cancelled/void and committed to history. Suite validates slot reopen and lifecycle notices. Confirm actual approved external delivery and new facility/patient policies. |
| T23 | Owner downgrades below seat count | Missing | No subscription seat/downgrade model. Test outstanding overage, notice, grace, and continued safe access. |
| T24 | Provider changes fee after booking | Partial | Payment stores server-calculated cents and currency. Suite checks the booked fee. Explicitly change the catalog after booking and verify snapshot across displays and documents. |
| T25 | Privileged user attempts access without MFA | Missing | No privileged MFA or distinct platform user. Direct privileged page/action must require an actual challenge and fresh session. |

## §22.15 design acceptance

| ID | Scenario | Status | Evidence or missing proof |
|---|---|---|---|
| UX01 | All route inventory entries | Partial | Every present route and component classified. Owner-approved tokens/shells and after coverage await implementation. |
| UX02 | 320–1920 px widths and zoom | Partial | Eight layout widths reviewed. Four demo pages overflow on phones. Need actual browser zoom/200% and calendar/list parity. |
| UX03 | Keyboard and assistive tech | Partial | Skip link and cancel-dialog keyboard focus passed. Full keyboard journeys and real desktop/mobile AT unverified. |
| UX04 | Loading, empty, error, offline | Partial | Booking/no-results/empty/404 visible. Missing traffic interruption, maintenance, scoped 403, offline and session-expired recovery. |
| UX05 | Search filters and profile navigation | Partial | Signed-in filters reflect real roster and safe next preserves query. No public approved index, pagination or verified scroll return. |
| UX06 | Booking slot becomes unavailable | Partial | Server denies competing fixed reservations. Test browser collision, proposed replacement time and preserved form values end to end. |
| UX07 | Booking pending vs confirmed | Partial | The cancelled pay-at-clinic deep link incorrectly calls it a test payment. Confirmed, awaiting-payment and expired have distinct stored states. No request-for-approval or provider acceptance state. |
| UX08 | Reception daily workflow | Missing | Reception-equivalent clinic admin can inspect but cannot create, check in or complete a visit. |
| UX09 | Practitioner multi-location schedule | Missing | Weekly availability works for assigned doctor. No multi-branch identity, branch presentation or overlap guarantee. |
| UX10 | Admin verification review | Missing | No separately authorized verification officer/domain/evidence workflow. |
| UX11 | Subscription entitlements | Missing | No organization entitlements, actual subscription checkout/manual ledger or grace view. |
| UX12 | Unauthorized direct link and session expiry | Partial | Guest direct link, wrong role and sign-out fresh navigation passed. The tested stale clinic bookmark displays a different authorized visit. Explicit 403/expiry, stale browser views and new role edges need tests. |
| UX13 | Branding and content sweep | Partial | Reachability/brand/assets audited. Old logo, incomplete legal footer/metadata, demo files and unapproved rights remain. |
| UX14 | Performance and responsive images | Partial | Local hero 68.4 KB. Home initial fetched JS 232.3 KB gzip exceeds 200 KB. Mobile field INP/p75 unknown. |
| UX15 | Form validation and retry | Partial | Real submit and cancel confirmed. Error handling and revision exist. General idempotency and invalid/retry/AT coverage missing. |
| UX16 | Visual regression | Before baseline delivered | 25 states × 3 sizes. True after images and first captures for absent billing/verification require implementing those roles. |
| UX17 | Gated features | Partial | Named roles denied demo pages. Loopback flag and disabled wallet states covered. Add release contract for all future clinical, ranking, online collection and entitlement gates. |
| UX18 | Cross-browser | Partial | Chrome full pilot flow, Firefox/Edge/WebKit sign-in and own visit. Safari on actual Apple devices and low-end Android not verified. |
| UX19 | Existing feature regression | Partial | 28 integration/domain tests and one separate public smoke passed, plus shared browser record. PRD T01–25 are not a passed suite, and CI reschedule race remains open. |
| UX20 | Usability pilot | Unverified | Earlier fictional clinic rehearsal passed per owner. The proposed redesign still requires observed 5-patient/3-staff tasks, baseline timing, issues and retest. |

## §19 launch gates

| Gate | Decision and required owner |
|---|---|
| 406 · Legal, contracts, registrations | Open. Zimbabwe-qualified legal reviewer and clinic approve roles, retention, data location, licensing and terms. |
| 407 · Verified providers and truthful public claims | Open. Verification owner documents evidence/expiry, approval and publication. Audit fixture isolation and imagery. |
| 408 · Auth/MFA, tenancy, backup, audit, retention, incidents | Open. Engineering and clinic privacy/ops sign after independent controls and timed restore. Recurring backups are paused. |
| 409 · Patient, clinician, receptionist, owner, administrator E2E | Partial. Three pilot roles exercised. True receptionist, owner and platform roles absent. |
| 410 · Concurrency, delivery retry, cancellation and billing failure | Partial. Pilot tests green locally, historical intermittent move. No variable interval or subscription failure coverage. |
| 411 · Payment and receipts | Partial. Sandbox gateway only. Actual clinic consultation and platform billing policies/ledgers need separate approval. |
| 412 · Mobile, accessibility, performance, monitoring | Partial. Repeatable local baseline. Physical devices, AT, field CWV, pilot-load p95 and operational alerts open. |
| 413 · Section 22 deliverables and complete rebrand regression | Partial. Audit/design specs supplied. Brand sign-off, runtime implementation, after comparisons and UX acceptance open. |
| 414 · Support, onboarding and training | Open. Nominate staffed contact, urgent escalation, clinic diary owner, formal onboarding guide and role-specific training. |
| 415 · Production configuration, isolation, rollback, restore | Partial. Prior isolated fictional restore. Recheck credentials/permissions, backup and operational rollback for candidate build. |
| 416 · Pilot feedback, authorization and gates | Open. Previous pilot rehearsal is useful baseline evidence. Observe new workflows, resolve critical issues and obtain separate staging/production approval. |

## Release and support procedure for the eventual candidate

Engineering runs the same build/checks locally and in CI, records commit/migration IDs, adds package-specific real workflow tests and updates this matrix without overwriting its baseline. Attach screenshots, evidence of access denial, persisted results and the measured performance envelope. Confirm rollback artifact compatibility first. Technical/clinic owners rehearse a conflicting slot, message-provider outage, payment exception, staff revocation and downtime diary reconciliation. Retain redacted incident references. Operators need named owners for privacy, the working diary, verification, failed deliveries, subscription/payment discrepancies and recovery. Hold publication if a clinic cannot verify who owns these queues.

Product reviews the audit gaps, outstanding mitigations, patient/staff observations and signed clinic decisions. Staging release and any production deployment need owner approval. A backup rollback can discard bookings made after a snapshot. Reconcile the live diary and require a separately approved recovery decision before any restoration to production.
